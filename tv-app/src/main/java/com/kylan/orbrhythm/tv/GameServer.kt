package com.kylan.orbrhythm.tv

import android.content.res.AssetManager
import fi.iki.elonen.NanoHTTPD
import fi.iki.elonen.NanoWSD
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.Inet4Address
import java.net.NetworkInterface

/** Must match shared/protocol.ts. */
const val PORT = 8787
private const val MAX_MESSAGE = 16 * 1024
private val THIS_DEVICE = setOf("127.0.0.1", "::1", "0:0:0:0:0:0:0:1")
private val TYPES = mapOf(
  "html" to "text/html", "js" to "text/javascript", "css" to "text/css",
  "webp" to "image/webp", "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "png" to "image/png",
)

/**
 * The same job as server/server.ts: serves the TV page and relays messages between one phone and the TV.
 * For home use: there is no pairing or sign-in yet, so anyone on the network can connect as the phone.
 */
class GameServer(private val assets: AssetManager, private val onExit: () -> Unit) : NanoWSD(PORT) {
  private var phone: Client? = null
  private var tv: Client? = null

  override fun serveHttp(session: IHTTPSession): Response {
    val here = session.remoteIpAddress in THIS_DEVICE
    if (session.uri == "/info") {
      val info = JSONObject()
        .put("addresses", JSONArray(addresses()))
        .put("backgrounds", JSONArray(backgrounds()))
        .put("canExit", here)
      return newFixedLengthResponse(Response.Status.OK, "application/json", info.toString())
    }
    if (session.uri == "/exit") {
      // The custom header stops other web pages from sending this.
      if (!here || session.method != NanoHTTPD.Method.POST || session.headers["x-orb"] != "exit") {
        return newFixedLengthResponse(Response.Status.FORBIDDEN, MIME_PLAINTEXT, "")
      }
      onExit()
      return newFixedLengthResponse(Response.Status.NO_CONTENT, MIME_PLAINTEXT, "")
    }

    val path = session.uri.removePrefix("/").ifEmpty { "index.html" }
    val type = TYPES[path.substringAfterLast('.').lowercase()]
    if (type != null && ".." !in path) {
      try {
        return newChunkedResponse(Response.Status.OK, type, assets.open(path))
      } catch (_: IOException) {
        // Not one of the game's files.
      }
    }
    return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Not found")
  }

  override fun openWebSocket(handshake: IHTTPSession): WebSocket {
    val role = handshake.parameters["role"]?.firstOrNull()
    // Only this device's own page may be the screen.
    val isTv = role == "tv" && handshake.remoteIpAddress in THIS_DEVICE
    return Client(handshake, isTv)
  }

  private inner class Client(handshake: IHTTPSession, private val isTv: Boolean) : WebSocket(handshake) {
    override fun onOpen() {
      synchronized(this@GameServer) {
        // The newest connection wins, so reconnecting the phone just works.
        val old = if (isTv) tv else phone
        if (isTv) tv = this else phone = this
        old?.drop()
      }
      announce()
    }

    override fun onMessage(message: WebSocketFrame) {
      if (message.binaryPayload.size > MAX_MESSAGE) return
      val other = synchronized(this@GameServer) {
        // A replaced connection is no longer listened to.
        if (this !== (if (isTv) tv else phone)) return
        if (isTv) phone else tv
      }
      other?.deliver(message.textPayload)
    }

    override fun onClose(code: WebSocketFrame.CloseCode?, reason: String?, initiatedByRemote: Boolean) = gone()

    override fun onException(exception: IOException) = gone()

    override fun onPong(pong: WebSocketFrame) {}

    fun deliver(text: String) {
      try {
        send(text)
      } catch (_: IOException) {
        gone()
      }
    }

    private fun drop() {
      try {
        close(WebSocketFrame.CloseCode.NormalClosure, "replaced", false)
      } catch (_: IOException) {
        // Already gone.
      }
    }

    private fun gone() {
      synchronized(this@GameServer) {
        when {
          tv === this -> tv = null
          phone === this -> phone = null
          else -> return
        }
      }
      announce()
    }
  }

  private fun announce() {
    val (clients, message) = synchronized(this) {
      listOfNotNull(phone, tv) to
        JSONObject().put("type", "peers").put("phone", phone != null).put("tv", tv != null).toString()
    }
    clients.forEach { it.deliver(message) }
  }

  private fun backgrounds() = (assets.list("backgrounds") ?: emptyArray())
    .filter { TYPES[it.substringAfterLast('.').lowercase()]?.startsWith("image/") == true }
    .sorted()
    .map { "/backgrounds/${android.net.Uri.encode(it)}" }

  // Read each time: the address can change while the app is open.
  private fun addresses(): List<String> = NetworkInterface.getNetworkInterfaces().toList()
    .filter { it.isUp && !it.isLoopback }
    // Wi-Fi or a cable first: the phone app is told the first one.
    .sortedBy { if (it.name.startsWith("wlan") || it.name.startsWith("eth")) 0 else 1 }
    .flatMap { it.inetAddresses.toList() }
    .filterIsInstance<Inet4Address>()
    .mapNotNull { it.hostAddress }
}
