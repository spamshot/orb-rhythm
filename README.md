# orb-rhythm (working name)

A no-headset fitness rhythm game: the phone tracks you with its camera, the TV shows the orbs.

Punch the balloons and boxes on the beat. Status, rules and how it works are in [BUILD.md](BUILD.md).

## Demo

[![Watch the demo on YouTube](https://img.youtube.com/vi/otcm4enZydA/maxresdefault.jpg)](https://youtu.be/otcm4enZydA)

[Watch the demo on YouTube](https://youtu.be/otcm4enZydA)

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

Then enter the Pi's address (shown on the TV) in the phone app. **Exit** on the Pi's screen (needs a mouse,
hidden during a game) closes the game to the desktop; the **Orb Rhythm** desktop icon opens it again.

## To look at

- **Hit box:** on the TV a hit counts when the middle of the wrist, where the glove is drawn, is inside the circle (`HIT_RADIUS` in
  `shared/rules.ts`). The phone on its own does the same, see `App.tsx` and `src/game.ts`.

## Run on an Android phone

Connect the phone with USB debugging on, then:

    $env:JAVA_HOME = "C:\Users\kylan\.gradle\jdks\eclipse_adoptium-21-amd64-windows.2"; npx expo run:android

## Checks

    npm test
    npm run typecheck
