# Branding

| File | Use |
|---|---|
| `icon.svg` | Source of the application icon |
| `icon.png` | 512 x 512 export used by the Linux and Windows packages (`frontend/electron-builder.yml`) |
| `concepts/` | The icon concepts that were considered, with `preview.png` side by side |

The icon shows several repositories converging into one trunk: Arbor's workspaces bring many repositories together. The lane colours follow the commit graph of the application.

After editing `icon.svg`, export the PNG again:

```bash
rsvg-convert -w 512 -h 512 resources/branding/icon.svg -o resources/branding/icon.png
```

The icon is original. It does not use the Git logo, which is a trademark of the Software Freedom Conservancy.
