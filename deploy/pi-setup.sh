#!/bin/bash
# Run on the Pi by deploy-pi.ps1. Safe to run again after every update.
set -euo pipefail

app="$HOME/orb-rhythm"

need=()
command -v node >/dev/null || need+=(nodejs)
command -v chromium >/dev/null || need+=(chromium)
command -v curl >/dev/null || need+=(curl)
if [ ${#need[@]} -gt 0 ]; then
  sudo apt-get update -q
  sudo apt-get install -y -q "${need[@]}"
fi

# The game server, restarted if it ever stops. Installing it needs sudo, so that only happens once:
# updates just stop the old process and let systemd start the new code.
if [ ! -f /etc/systemd/system/orb-rhythm.service ]; then
  sudo tee /etc/systemd/system/orb-rhythm.service >/dev/null <<UNIT
[Unit]
Description=Orb Rhythm game server
After=network.target

[Service]
User=$USER
ExecStart=$(command -v node) $app/server/server.mjs
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
  sudo systemctl daemon-reload
  sudo systemctl enable -q --now orb-rhythm
  # Keep the TV from blanking while you play.
  sudo raspi-config nonint do_blanking 1
else
  pkill -f "$app/server/server.mjs" || true
fi

# Open the game full screen when the desktop starts.
cat > "$app/kiosk.sh" <<'KIOSK'
#!/bin/bash
until curl -sf http://localhost:8787/info >/dev/null; do sleep 1; done
exec chromium --ozone-platform=wayland --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic \
  --autoplay-policy=no-user-gesture-required http://localhost:8787
KIOSK
chmod +x "$app/kiosk.sh"

# The way back in after pressing Exit.
mkdir -p "$HOME/Desktop"
cat > "$HOME/Desktop/orb-rhythm.desktop" <<SHORTCUT
[Desktop Entry]
Type=Application
Name=Orb Rhythm
Exec=$app/kiosk.sh
Icon=applications-games
Terminal=false
SHORTCUT
chmod +x "$HOME/Desktop/orb-rhythm.desktop"

autostart="$HOME/.config/labwc/autostart"
mkdir -p "$(dirname "$autostart")"
grep -qF "$app/kiosk.sh" "$autostart" 2>/dev/null || echo "$app/kiosk.sh &" >> "$autostart"


# If the desktop is already showing the game, reload it so an update appears without a reboot.
if pgrep -f "chromium.*kiosk" >/dev/null; then
  pkill -f chromium || true
  sleep 3
  XDG_RUNTIME_DIR="/run/user/$(id -u)" WAYLAND_DISPLAY=wayland-0 DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus" \
    setsid -f "$app/kiosk.sh" >/dev/null 2>&1
fi