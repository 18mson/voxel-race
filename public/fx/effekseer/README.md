# Effekseer Power-Up FX Assets

**EffekseerForWebGL 1.70e** (`effekseer.min.js`, `effekseer.wasm`, and sample `.efk` effects in `effects/Resources/`) is installed and loaded lazily only when at least one effect is registered in `effects/manifest.json` on `desktop-high` devices.
Pass `?noefk` in the URL to disable Effekseer and force `SpriteSheetFxPool`.

## Enabling Custom `.efkefc` (or Sample `.efk`) Effects
Drop your `.efkefc` files inside `effects/` and register them in `effects/manifest.json` (paths relative to `effects/`):
```json
{
  "explosion": "explosion.efkefc",
  "barge": "barge.efkefc",
  "nitro": "nitro.efkefc"
}
```
Supported keys: `pickup`, `shunt_fire`, `explosion`, `shield` *(looping)*, `shield_block`, `barge`, `nitro` *(looping)*, `mine_drop`, `repair`, `wreck`.

Any unregistered key falls back automatically to `SpriteSheetFxPool`. Place referenced textures inside `textures/` and prefer crisp/pixelated textures to match the voxel aesthetic.
