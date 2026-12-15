package com.kylan.orbrhythm.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import java.io.IOException

/** Runs the game server and shows its page full screen. */
class MainActivity : Activity() {
  private lateinit var web: WebView
  private lateinit var server: GameServer

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    web = WebView(this).apply {
      settings.javaScriptEnabled = true
      settings.mediaPlaybackRequiresUserGesture = false
      // For the best scores.
      settings.domStorageEnabled = true
      webViewClient = WebViewClient()
    }
    setContentView(web)

    server = GameServer(assets) { runOnUiThread { finishAndRemoveTask() } }
    try {
      // Both ends send something at least every 2 seconds, so a silent connection is a dead one.
      server.start(15_000, false)
    } catch (e: IOException) {
      Toast.makeText(this, "Port $PORT is in use: ${e.message}", Toast.LENGTH_LONG).show()
      finish()
      return
    }
    web.loadUrl("http://localhost:$PORT")
    web.requestFocus()
  }

  override fun onDestroy() {
    server.stop()
    web.destroy()
    super.onDestroy()
  }
}
