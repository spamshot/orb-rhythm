package expo.modules.posecamera

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PoseCameraModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PoseCamera")

    View(PoseCameraView::class) {
      Events("onPose", "onCameraError")

      Prop("lens") { view: PoseCameraView, lens: String -> view.setLens(lens) }

      OnViewDestroys { view: PoseCameraView -> view.release() }
    }
  }
}
