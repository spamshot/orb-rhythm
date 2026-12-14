# orb-rhythm (working name)

A no-headset fitness rhythm game: the phone tracks you with its camera, the TV shows the orbs.

## Current step: Phase 1 camera test

The front camera shows a skeleton overlay. Hit the pink circle with either wrist.
The screen shows hits, frames per second, pose time and time to the last hit.

- `modules/pose-camera/` - local Expo module (Kotlin, CameraX + ML Kit Pose), Android only
- `src/game.ts` - hit and target logic
- `App.tsx` - camera screen

## Play on the TV

    npm run tv

Open http://localhost:8787 on the computer that is plugged into the TV, full screen, and press Start.
In the phone app, enter the address shown on that page and tap Connect to TV.

- Over USB instead of Wi-Fi: run `adb reverse tcp:8787 tcp:8787` and connect to `localhost`.
- Over Wi-Fi, Windows Firewall must allow Node on the current network profile.
- `node server/fake-phone.ts` pretends to be a phone, to try the TV page alone.

Code: `server/` (relay), `tv/` (game page), `shared/` (messages and game rules).
Not done yet: QR pairing, delay calibration, music.

## Raspberry Pi console

A Pi 4 with Raspberry Pi OS (desktop, auto-login, SSH key sign-in) runs the server and shows the game full
screen on boot. No PC is needed to play. To install or update it:

    .\deploy\deploy-pi.ps1 -Pi user@pi-address

Then enter the Pi's address (shown on the TV) in the phone app.

## To look at

- **Orb hit box:** review how a hit is detected. Today only the wrist point counts (not the hand or fist),
  and it has to be inside the circle (radius is 9% of screen width). See `App.tsx` and `src/game.ts`.

## Run on an Android phone

Connect the phone with USB debugging on, then:

    $env:JAVA_HOME = "C:\Users\kylan\.gradle\jdks\eclipse_adoptium-21-amd64-windows.2"; npx expo run:android

## Checks

    npm test
    npm run typecheck
