# Orb Rhythm build notes

A no-headset fitness rhythm game: the phone watches you with its camera, the TV shows the targets, and
you punch to the beat. Working name. Last updated 2026-12-14.

## Where it stands

**The target is Google TV**: most players have a TV stick, not a Raspberry Pi. No stick is on hand to test
with yet, so new work is built and tried on the Pi. Both show the same page (`tv/`), so it carries over.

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
| Google TV app | Runs the game and server on the TV, remote control | Built, not yet tried on a TV |
| 6. Raspberry Pi console | Full screen on boot, no PC needed | Done, used for testing |
| 7. Show it off | README with GIF, portfolio page, resume | Not started |

## How it plays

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
- Start and Stop are on both the TV and the phone. **Exit** on the Pi's screen closes to the desktop.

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
| Game rules and scoring | `shared/rules.ts` |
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

- The game's name.
- Whether an iOS controller ships at launch or after Android. The camera module is Android only.
