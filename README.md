# orb-rhythm (working name)

A no-headset fitness game: a camera tracks your body, the TV shows the game, and your hands are the
controller. The camera can be an Android phone or a webcam on a PC.

## Demo

[![Watch the demo on YouTube](https://img.youtube.com/vi/otcm4enZydA/maxresdefault.jpg)](https://youtu.be/otcm4enZydA)

[Watch the demo on YouTube](https://youtu.be/otcm4enZydA)

## Games

| Game | What you do |
|---|---|
| **Boxing** | Punch balloons and boxes on the beat. |
| **Picnic Defense** | Punch waves of ants before they reach the food. Red ants need the red glove, blue ants the blue one, and two-color ants need both. |
| **Syrup Slice** | Swipe through flying pancakes and waffles, and leave the burnt ones. |

Pick a game by holding a hand on its card, or with a mouse or TV remote. Full rules are in
[BUILD.md](BUILD.md).

## Play with a PC and webcam

No phone needed. Set up once, with Node 24:

    npm install

Then download the
[body tracking model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task)
(5.8 MB) and save it as `models/pose_landmarker_lite.task`.

To play:

    npm run tv

1. Open `http://localhost:8787` in Chrome, click **Use this computer's webcam** and allow the camera.
2. For a TV, connect an HDMI cable, move the window to the TV and press F11. Casting the tab lagged too
   much to play.
3. Put the webcam by the TV and stand back until it sees from your hips to above your head.

## Play with an Android phone

Build and install the app with USB debugging on and `JAVA_HOME` set to JDK 21:

    npx expo run:android

Run `npm run tv`, open `http://localhost:8787` on the computer plugged into the TV, then enter the address
shown there in the phone app and tap Connect to TV.

- Over USB instead of Wi-Fi: run `adb reverse tcp:8787 tcp:8787` and connect to `localhost`.
- Over Wi-Fi, Windows Firewall must allow Node on the current network profile.

## Raspberry Pi console

A Pi 4 with Raspberry Pi OS (desktop, auto-login, SSH key sign-in) runs the server and shows the game full
screen on boot, with a phone as the camera. No PC is needed to play. To install or update it:

    .\deploy\deploy-pi.ps1 -Pi user@pi-address

Then enter the Pi's address (shown on the TV) in the phone app. **Exit** on the Pi's menu (needs a mouse)
closes the game to the desktop; the **Orb Rhythm** desktop icon opens it again. A Pi 4 is too slow to do
the body tracking itself.

## Google TV

`tv-app/` puts the game and its server on a Google TV, with a phone as the camera. It has not been tried
on a TV yet. Build steps are in [BUILD.md](BUILD.md).

## Code

| Folder | What is in it |
|---|---|
| `App.tsx`, `src/`, `modules/` | Phone app: camera, body tracking, punch detection |
| `tv/` | Game page, including webcam tracking |
| `shared/` | Game rules and messages |
| `server/` | Serves the game and relays messages |
| `tv-app/`, `deploy/` | Google TV app and Raspberry Pi install |

Checks:

    npm test
    npm run typecheck

`node server/fake-phone.ts` pretends to be a phone, to try the game page without one.

Not done yet: QR pairing, delay calibration, music.

## License

[GNU AGPL v3](LICENSE).
