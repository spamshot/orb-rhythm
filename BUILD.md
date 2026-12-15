# Orb Rhythm build notes

A no-headset fitness rhythm game: the phone watches you with its camera, the TV shows the targets, and
you punch to the beat. Working name. Last updated 2026-12-14.

## Where it stands

**The target is Google TV**: most players have a TV stick, not a Raspberry Pi. No stick is on hand to test
with yet, so new work is built and tried on the Pi. Both show the same page (`tv/`), so it carries over.

The TV opens on a game menu with three games: Boxing, Picnic Defense and Syrup Slice. Boxing and
Syrup Slice run on the Pi with a real player. Picnic Defense worked on its first play on the Pi; its glove colors are new
since then. See **To check**.

Playable end to end with a Pixel 9 Pro as the controller and a Raspberry Pi 4 on the TV. The Google TV app
(`tv-app/`) builds and its server has been tested on a phone, but it has not been run on a TV yet.
There is no music, only a metronome click.

| Phase | Item | State |
|---|---|---|
| 1. Pose tracking | React Native app with a custom native build | Done |
| | Live camera with skeleton overlay, frames per second shown | Done |
| | Left and right punch detection | Done |
| | Squats and dodges | Not started |
| 2. Phone to TV | React and TypeScript game screen | Done |
| | WebSocket link with timestamped messages | Done |
| | Targets on a fixed tempo, scoring | Done |
| | QR code pairing | Not started (the address is typed in) |
| 3. Music and timing | Hit windows and combos | Done |
| | Royalty-free tracks with beat maps | Not started |
| | "Clap on the beat" calibration | Not started |
| | Difficulty levels | Not started |
| | 30 to 60 second demo video | Not started |
| 4. Your own music | MP3 beat detection, Listen mode | Not started |
| 5. Backend and quality | Node API, Postgres, leaderboard, AWS | Not started |
| | Unit tests for scoring and detection | Done, run by hand |
| | GitHub Actions | Not started |
| Games | Menu, picked by hand, remote or mouse | Done, first play on the Pi looked good |
| | Syrup Slice, the pancake and waffle slicing game | Done, first play on the Pi looked good |
| | Picnic Defense, punching ants in waves, with a best score | Done, first play worked; glove colors not yet played |
| PC with a webcam | The computer's browser tracks you, no phone needed; HDMI to the TV | Done, lag was fine over HDMI |
| Google TV app | Runs the game and server on the TV, remote control | Built, not yet tried on a TV |
| 6. Raspberry Pi console | Full screen on boot, no PC needed | Done, used for testing |
| 7. Show it off | README with GIF, portfolio page, resume | Not started |

## How it plays

### Menu

Hold a hand on a card for 1.2 s, or use the remote or mouse. Boxing and Syrup Slice sit at chest height
and wide apart, and Picnic Defense sits above the head, so a resting guard touches none of them. The
same works on **Start**, **Play again** and **Games**
whenever no game is running. The phone's Start button plays the last game.

### Boxing

- A target appears 1.5 s before its beat: a balloon, or every fourth time a box worth double. Tempo is
  90 BPM with one target every 5 beats.
- A hit counts when a wrist, where the glove is drawn, is inside the target. In punch mode (the default)
  that hand also has to be punching, fast enough. Touch mode needs no punch.
- Perfect is within 120 ms of the beat (100 points), Good within 300 ms (50). Every 10 hits in a row
  raises the multiplier, up to 4x.
- A punch that reaches the target but is too slow shows **Too slow**. You can swing again while the
  timing window is open.
- The gloves (red left, blue right) sit side-on and face the screen on each detected swing.
- Balloons pop and boxes break. The figure itself is not drawn, only the gloves.
- Start and Stop are on both the TV and the phone. **Exit**, on the menu of the Pi or Google TV, closes
  the game.

### Picnic Defense

- Ants walk an S-shaped path from their nest to a picnic. Punch them before they get there.
- A hit needs a punch, as in Boxing, landing within 0.45 shoulder widths of the ant. One punch can squash
  several ants.
- Black workers fall to either glove (10 points).
- Red ants only fall to the red (left) glove, blue ants only to the blue (right) one (15 points). The
  wrong glove does nothing and says which to use.
- Soldiers, big and half red, half blue, join at wave 2 and need one punch from each glove, in either
  order (30 points).
- Runners, green and faster, join at wave 3 and fall to either glove (15 points).
- Every ant that reaches the picnic eats a cookie. The game ends when all 5 are gone.
- Waves grow, bunch up and speed up. Clearing one is worth 50 points times the wave number. Every 10
  squashes in a row raises the multiplier, up to 4x.
- The best score and its wave are kept on the TV (the browser's local storage).

### Syrup Slice

- Pancakes and waffles are tossed up for 60 seconds, more of them as the round goes on. Swipe a hand
  through one to slice it (10 points). Every 10 in a row raises the multiplier, up to 4x.
- A burnt one (black, cracked and smoking) costs 50 points and the combo. Leave it to fall.
- Letting food fall ends the combo.
- A swipe counts from 2.5 shoulder widths per second. In the recordings of standing in guard the wrists
  stayed under 1 nine times in ten.
- The phone needs no change: the TV works out swipes from the wrist positions.

## How it works

The phone sends small messages, never video. `server/server.ts` serves the TV page and relays between
one phone and one TV; the newest connection wins.

| Part | Where |
|---|---|
| Camera and ML Kit pose tracking (Kotlin, CameraX) | `modules/pose-camera/` |
| Phone screen | `App.tsx`, `src/Overlay.tsx` |
| Body coordinates, in shoulder widths | `src/body.ts`, `src/game.ts` |
| Punch detection and speed | `src/punch.ts` |
| Link to the TV | `src/tvLink.ts`, `shared/protocol.ts` |
| Webcam as the controller | `tv/src/webcam.ts` |
| Boxing rules and scoring | `shared/rules.ts` |
| Syrup Slice rules and scoring | `shared/slice.ts` |
| Picnic Defense rules and scoring | `shared/ants.ts` |
| Picking buttons by hand | `tv/src/hold.ts` |
| Glove smoothing on the TV | `shared/smooth.ts` |
| TV page and drawing | `tv/src/` |
| Google TV app | `tv-app/` |
| Pi install | `deploy/` |

### Punch detection

A fist coming at the camera makes the forearm look shorter and the elbow lift. `readArm` adds the two
into one number per arm, about 1.7 in guard and 1.0 or less in a punch. A punch is a quick fall to
`PUNCH_AT`, and the arm has to return to `REARM_AT` before it can punch again. Speed is how fast the
number fell; below `MIN_SPEED` it does not score.

ML Kit's depth estimate is not used for this. With the fists raised it swung by more than a shoulder
width while the player stood still. In a recording of standing in guard, the depth-based detector fired
83 times and the current one not at all.

**Retuning:** log the shoulders, elbows and wrists of every frame for a while, once standing still and
once punching. Stream `adb logcat` to the PC while recording (the phone's own buffer holds under a
minute), then replay the takes through `src/punch.ts`.

### Delay

About 105 ms from camera to TV: camera 58, tracking 24, app 15, Wi-Fi 10. The TV runs at 60 fps on the
Pi. What made the difference:

- 480 by 360 frames for tracking, with the camera's noise reduction and stabilization off.
- The TV draws at most 960 pixels wide (the Pi went from about 10 to 60 fps).
- The phone stops redrawing its own screen while the TV is connected.

## Build and run

Tests and types:

    npm test
    npm run typecheck

To try the TV page without a phone, start the server with `npm run tv`, then run
`node server/fake-phone.ts` (punches), or add `slice` (swipes), `ants` (punches along the ants' path), or `left`, `top` or `right` (holds a menu card).

Play on a PC with a webcam, no phone (tracking is MediaPipe pose lite, in the browser; it reuses
`src/body.ts` and `src/punch.ts` and connects as if it were the phone):

1. Once, after `npm install`, download the tracking model (5.8 MB, not in git) to
   `models/pose_landmarker_lite.task` from
   `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`.
2. `npm run tv`, open `http://localhost:8787` in Chrome, click **Use this computer's webcam** and allow
   the camera. It has to be `localhost`: browsers give no camera to a page opened by network address.
3. To show it on a TV, connect an HDMI cable, move the Chrome window to the TV and press F11.
   Casting the tab instead lagged about 2 s on a Vizio M65Q6, too slow to play.

`PORT=8788` in the environment runs a second server beside one already going (the phone always uses
8787).

Google TV app, with `JAVA_HOME` on JDK 21 and `ANDROID_HOME` on the Android SDK:

    npm run tv:build
    cd tv-app
    .\gradlew.bat assembleDebug
    adb install -r build\outputs\apk\debug\orb-rhythm-tv-debug.apk

It serves the same TV page as `server/server.ts`, so a change to either server goes in
`tv-app/src/main/java/com/kylan/orbrhythm/tv/GameServer.kt` too.

Install or update the Pi (SSH key sign-in):

    .\deploy\deploy-pi.ps1 -Pi user@pi-address

Release build for the phone, after `npx expo prebuild` on a fresh clone, with `JAVA_HOME` on JDK 21:

    cd android
    .\gradlew.bat app:assembleRelease -PreactNativeArchitectures=arm64-v8a
    adb install -r app\build\outputs\apk\release\app-release.apk

A change to `shared/` or `src/punch.ts` needs both the Pi and the phone updated.

Images in `tv/public/backgrounds/` are used as game backgrounds. They are not in git until the rights to
share them are confirmed.

## To check

- Webcam play with a real player: frame rate, delay, whether punches register as well as on the phone
  (they were tuned on the phone's tracking), and how far back you have to stand.
- Picnic Defense with a real player: whether punches land on small targets, especially on the lowest run,
  whether red ants get hit reliably (left punches may be missed more often), whether the pace is fair, and whether the phone sees a hand raised to the top card.
- Picnic Defense frame rate on the Pi.
- Syrup Slice frame rate on the Pi: it read 18 fps just after a round started and 44 later, against 60 for
  boxing.
- Syrup Slice with a real player: whether the swipe speed, food size and pace feel right, and whether
  tracking keeps up with fast arms.
- The menu from across the room: whether holding a hand on a card is easy and never happens by accident.
- Google TV: frame rate, delay, remote buttons and sound on a real device.
- Fire TV: not tried. Sticks running Amazon's newer Vega OS cannot install Android apps.
- Left punches may be missed more than right: replaying the recordings gave 7 and 6 left against 10 and
  14 right.
- `MIN_SPEED` (3.5) is a first guess. Everyday punches measured 2.6 to 15, mostly 4 to 8, and no
  deliberately slow ones were recorded.
- Sound on the Pi has not been checked.
- Exit with a real mouse click, and the desktop icon that reopens the game, have not been tried.

## Before the demo

- Hide the debug text: delay and punch speed on the TV, arm readings on the phone.
- Pick the final name.
- Add pairing: today anyone on the network can connect as the phone or the TV.

## Open decisions

- A webcam on the Pi instead of the phone. Speed test on the Pi 4 (2026-12-14, MediaPipe pose lite in
  Chromium, a still photo, no camera): 8.5 fps and 116 ms a frame on the graphics chip, 5.5 fps on the
  processor, against about 25 fps and 32 ms on the Pixel 9 Pro. Too slow for punches and swipes as tried.
  Native tracking, a Pi 5 and AI add-on boards are untested.
  **Decided: skip Pi-only play; the phone stays the camera.**
- The game's name.
- Whether an iOS controller ships at launch or after Android. The camera module is Android only.
