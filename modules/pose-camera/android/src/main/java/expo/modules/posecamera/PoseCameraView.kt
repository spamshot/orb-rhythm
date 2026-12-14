package expo.modules.posecamera

import android.content.Context
import android.os.SystemClock
import android.hardware.camera2.CameraCharacteristics
import android.util.Size
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.Pose
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.Executors
import kotlin.math.max

private const val LANDMARK_COUNT = 33

class PoseCameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onPose by EventDispatcher()
  private val onCameraError by EventDispatcher()

  private val previewView = PreviewView(context).apply {
    // TextureView mode, so React Native views can be drawn on top of the camera.
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
  }
  private val analysisExecutor = Executors.newSingleThreadExecutor()
  private val detector = PoseDetection.getClient(
    PoseDetectorOptions.Builder()
      .setDetectorMode(PoseDetectorOptions.STREAM_MODE)
      .build()
  )
  private var cameraProvider: ProcessCameraProvider? = null
  private var released = false
  private var lens = "front"
  private var useCases: Pair<Preview, ImageAnalysis>? = null
  /** Lenses this phone offers, in the order the app cycles through them. */
  @Volatile private var lenses = listOf("front")
  @Volatile private var mirrored = true
  /** Focal length divided by the sensor's long side; 0 if the camera does not report it. */
  @Volatile private var focalRatio = 0f

  init {
    addView(previewView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    startCamera()
  }

  private fun startCamera() {
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      try {
        val owner = appContext.currentActivity as? LifecycleOwner
          ?: throw IllegalStateException("No activity to attach the camera to")
        val provider = future.get()
        if (released) return@addListener

        // Preview and analysis share an aspect ratio so landmarks line up with what is on screen.
        val preview = Preview.Builder()
          .setResolutionSelector(selector(Size(1280, 960)))
          .build()
          .also { it.setSurfaceProvider(previewView.surfaceProvider) }
        val analysis = ImageAnalysis.Builder()
          .setResolutionSelector(selector(Size(640, 480)))
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .build()
          .also { it.setAnalyzer(analysisExecutor, ::analyze) }

        cameraProvider = provider
        useCases = preview to analysis
        lenses = findLenses(provider)
        bind()
      } catch (e: Exception) {
        onCameraError(mapOf("message" to (e.message ?: e.toString())))
      }
    }, ContextCompat.getMainExecutor(context))
  }

  @androidx.annotation.OptIn(ExperimentalCamera2Interop::class)
  private fun readFocalRatio(info: Camera2CameraInfo): Float {
    val focal = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)
      ?.firstOrNull() ?: return 0f
    val sensor = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE) ?: return 0f
    return focal / max(sensor.width, sensor.height)
  }

  fun setLens(value: String) {
    if (value == lens) return
    lens = value
    try {
      bind()
    } catch (e: Exception) {
      onCameraError(mapOf("message" to (e.message ?: e.toString())))
    }
  }

  /** (Re)attaches the camera for the chosen lens. Does nothing until the camera provider is ready. */
  private fun bind() {
    val provider = cameraProvider ?: return
    val (preview, analysis) = useCases ?: return
    val owner = appContext.currentActivity as? LifecycleOwner
      ?: throw IllegalStateException("No activity to attach the camera to")
    val back = lens == "backWide"

    provider.unbindAll()
    val camera = provider.bindToLifecycle(
      owner,
      if (back) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA,
      preview,
      analysis,
    )
    val minZoom = camera.cameraInfo.zoomState.value?.minZoomRatio ?: 1f
    val zoom = if (lens == "front") 1f else minZoom
    camera.cameraControl.setZoomRatio(zoom)
    mirrored = !back
    focalRatio = readFocalRatio(Camera2CameraInfo.from(camera.cameraInfo)) * zoom
  }

  /** Offers a wide option only where the phone can actually zoom out past its normal view. */
  private fun findLenses(provider: ProcessCameraProvider): List<String> {
    fun hasWide(selector: CameraSelector) = selector.filter(provider.availableCameraInfos)
      .firstOrNull()?.zoomState?.value?.minZoomRatio?.let { it < 0.97f } == true
    return listOfNotNull(
      "front",
      "frontWide".takeIf { hasWide(CameraSelector.DEFAULT_FRONT_CAMERA) },
      "backWide".takeIf { hasWide(CameraSelector.DEFAULT_BACK_CAMERA) },
    )
  }

  private fun selector(size: Size) = ResolutionSelector.Builder()
    .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
    .setResolutionStrategy(
      ResolutionStrategy(size, ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
    )
    .build()

  @androidx.annotation.OptIn(ExperimentalGetImage::class)
  private fun analyze(proxy: ImageProxy) {
    val media = proxy.image
    if (media == null || released) {
      proxy.close()
      return
    }
    val rotation = proxy.imageInfo.rotationDegrees
    val sideways = rotation == 90 || rotation == 270
    val imageWidth = if (sideways) proxy.height else proxy.width
    val imageHeight = if (sideways) proxy.width else proxy.height
    val startedAt = SystemClock.elapsedRealtime()

    detector.process(InputImage.fromMediaImage(media, rotation))
      .addOnSuccessListener { pose ->
        emit(pose, imageWidth, imageHeight, SystemClock.elapsedRealtime() - startedAt)
      }
      .addOnFailureListener { e ->
        onCameraError(mapOf("message" to (e.message ?: e.toString())))
      }
      .addOnCompleteListener { proxy.close() }
  }

  /**
   * Sends landmarks as a flat [x, y, likelihood] list, with x and y as fractions of this view and
   * x mirrored to match the front camera preview.
   */
  private fun emit(pose: Pose, imageWidth: Int, imageHeight: Int, inferenceMs: Long) {
    val viewWidth = width.toFloat()
    val viewHeight = height.toFloat()
    if (released || viewWidth == 0f || viewHeight == 0f) return

    val scale = max(viewWidth / imageWidth, viewHeight / imageHeight)
    val offsetX = (viewWidth - imageWidth * scale) / 2f
    val offsetY = (viewHeight - imageHeight * scale) / 2f

    val values = DoubleArray(if (pose.allPoseLandmarks.isEmpty()) 0 else LANDMARK_COUNT * 3)
    val depths = DoubleArray(values.size / 3)
    for (landmark in pose.allPoseLandmarks) {
      val i = landmark.landmarkType * 3
      val x = (landmark.position.x * scale + offsetX) / viewWidth
      val y = (landmark.position.y * scale + offsetY) / viewHeight
      // The front preview is mirrored; the back one is not.
      values[i] = if (mirrored) 1.0 - x else x.toDouble()
      values[i + 1] = y.toDouble()
      values[i + 2] = landmark.inFrameLikelihood.toDouble()
      // Same scale as x. Smaller means closer to the camera.
      depths[landmark.landmarkType] = (landmark.position3D.z * scale / viewWidth).toDouble()
    }
    // Focal length in view pixels, as a fraction of view height, for estimating distance.
    val focal = focalRatio * max(imageWidth, imageHeight) * scale / viewHeight
    onPose(mapOf("lenses" to lenses, "focal" to focal.toDouble(), "landmarks" to values.toList(), "depths" to depths.toList(), "inferenceMs" to inferenceMs.toInt()))
  }

  fun release() {
    released = true
    cameraProvider?.unbindAll()
    detector.close()
    analysisExecutor.shutdown()
  }
}
