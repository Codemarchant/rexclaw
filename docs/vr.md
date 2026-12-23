# VR, phones and tablets

[← README](../README.md) | [日本語](ja/vr.md)

Meet your companion in a headset, or call them from any device on your WiFi.

Open the app in your headset's own browser (Quest, Pico, …) and press the
cube button to stand with your companion in VR. On browsers that support
passthrough, the same button enters **mixed reality**, with your companion in
your real room, and the in-headset panel toggles Virtual/Passthrough.
WebXR and the microphone only work on secure (HTTPS) origins, so the app
has a built-in HTTPS mode; the headset and the PC just need to be on the
same WiFi.

The same HTTPS mode is what unlocks **phones and tablets** too: any device
on your WiFi can open the same URL, and because the page is served over
HTTPS the microphone works there: full voice calls from your phone, plus
installing it as an app (Add to Home Screen). Over plain HTTP another
device could only browse and text-chat.

**Desktop app (recommended):**

1. Turn on **Settings → VR headset & other devices (HTTPS)**. The app
   restarts its server in HTTPS mode and reloads; allow access if the
   firewall asks (Windows Firewall, or macOS's incoming-connections prompt).
2. The setting now shows an address like `https://192.168.1.42:8990/`.
   Open it in the headset's browser and accept the one-time certificate
   warning (Advanced → proceed).
3. Press the cube button. The conversation starts (or resumes)
   automatically as you enter VR.

**From source (`run.sh` / `run.bat`):**

1. Start with HTTPS + LAN enabled:
   - Linux/macOS: `REXCLAW_SSL=1 REXCLAW_HOST=0.0.0.0 ./run.sh`
   - Windows: `set REXCLAW_SSL=1`, then `set REXCLAW_HOST=0.0.0.0`, then
     `run.bat`, on native Windows, not WSL (LAN devices can't reach a
     server inside WSL's virtual network).
2. Find the PC's LAN address (`ipconfig` on Windows, `ip addr` on Linux,
   `ipconfig getifaddr en0` on macOS) and open `https://<pc-ip>:8990` in the headset's browser; accept the
   certificate warning.
3. Press the cube button.

**Docker:**

1. In `docker-compose.yml`, change the port mapping to `"8990:8990"` and
   add `REXCLAW_SSL=1` under an `environment:` key.
2. Open `https://<host-ip>:8990` in the headset's browser; accept the
   certificate warning.
3. Press the cube button.

The self-signed certificate is generated once under `data/certs/`; set
`REXCLAW_SSL_CERT` / `REXCLAW_SSL_KEY` to use your own pair instead. The
app has no authentication, so only enable LAN serving on a network you
trust. (A PCVR/OpenXR setup works as well, since the Windows app's cube button
opens the scene in a VR-capable browser window, but the headset-browser
flow above is the recommended one.)
