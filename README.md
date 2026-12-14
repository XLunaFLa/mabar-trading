# Mabar Trading · XAUUSD

Aplikasi desktop multiplayer collaborative trading (`XAUUSD` · Akun Demo IDR · TradingView-style UI · Open Mic & Tatap Muka WebRTC).

## Install / Build di Linux (Ubuntu / Debian / Arch)

### Opsi 1: Download dari GitHub Actions Artifacts
Buka tab **Actions** di repository ini -> pilih workflow terbaru -> download artifact `mabar-trading-ubuntu-22.04` (berisi `.AppImage` dan `.deb`).

### Opsi 2: Build dari Source di Linux
```bash
# Ubuntu / Debian dependencies
sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf build-essential curl

# Clone & build
git clone https://github.com/XLunaFLa/mabar-trading.git
cd mabar-trading
npm install
npm run tauri build
```
Installer `.AppImage` dan `.deb` akan tersedia di `src-tauri/target/release/bundle/`.
