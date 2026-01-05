# Google 3D Explorer

Drone-like flight controls for Google Maps 3D Photorealistic tiles with interactive markers.

**[Live Demo →](https://atlantaspacemachine.com)** *(Fly over Atlanta, click markers to explore ground-level 3DGS scenes)*

## Features

- **WASD Flight Controls** - Smooth drone-style movement with sprint (Shift)
- **Q/E Altitude** - Ascend and descend
- **Mouse Look** - Drag to rotate camera heading and tilt
- **Scroll Zoom** - Adjust distance from terrain
- **Mobile Joystick** - Touch controls for phones/tablets
- **Interactive Markers** - Click-to-preview, click again to navigate
- **Location Navigation** - Arrow buttons to cycle through locations
- **Debug Mode** - Press G to see camera coordinates (useful for config)
- **Optional Bounds** - Restrict flight to a geographic area

## Setup

### 1. Get a Google Maps API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com/google/maps-apis/credentials)
2. Create a new project or select existing
3. Enable these APIs:
   - **Maps JavaScript API**
   - **Map Tiles API** (required for 3D tiles)
4. Create an API key and restrict it to your domain

### 2. Configure

```bash
cp config.example.js config.js
```

Edit `config.js` and add your API key:

```javascript
apiKey: 'YOUR_ACTUAL_API_KEY',
```

### 3. Install & Run

```bash
npm install
npm run dev
```

Open http://localhost:5173 in your browser.

## Configuration

### Overview Camera

Starting position when the page loads:

```javascript
overview: {
    center: { lat: 37.7749, lng: -122.4194, altitude: 0 },
    range: 12000,    // Distance from center (meters)
    tilt: 55,        // 0 = top-down, 90 = horizon
    heading: -20     // Compass direction (degrees)
}
```

### Locations

Each location creates a clickable marker:

```javascript
locations: [
    {
        id: 'unique-id',           // Used for localStorage return
        name: 'Display Name',       // Shown in nav bar
        type: 'splat',              // 'splat' = blue, 'pano' = orange
        description: 'Hover text',
        position: { lat: 37.82, lng: -122.48, altitude: 67 },
        camera: {                   // Optional: aerial view when selected
            range: 800,
            tilt: 60,
            heading: 45,
            altitude: 200
        },
        url: 'https://example.com/destination/'
    }
]
```

### Bounds (Optional)

Restrict camera movement to a geographic area:

```javascript
bounds: {
    north: 37.85,
    south: 37.65,
    east: -122.30,
    west: -122.55
}
```

Set to `null` for unrestricted flight:

```javascript
bounds: null
```

## Controls

### Desktop

| Key | Action |
|-----|--------|
| W/A/S/D | Move forward/left/back/right |
| Q/E | Descend/ascend |
| Shift | Sprint (2.5x speed) |
| Mouse drag | Look around |
| Scroll | Zoom in/out |
| G | Toggle debug mode |

### Mobile

- **Single finger drag** - Look around
- **Two finger drag** - Pan camera position
- **Pinch** - Zoom in/out
- **Joystick** - Movement (bottom right)
- **Speed slider** - Adjust flight speed

## Marker Interaction

1. **First click** on marker - Shows preview panel
2. **Second click** or **click panel** - Navigates to URL
3. **Click elsewhere** - Dismisses preview

## Debug Mode

Press **G** to toggle debug mode. Shows real-time:
- lat, lng, altitude
- range, tilt, heading

Use these values to configure location camera positions in `config.js`.

## Build for Production

```bash
npm run build
```

Output in `dist/` folder. Deploy to any static host.

## API Notes

- Uses Google Maps 3D API (currently in alpha/beta)
- Free during preview period, pay-as-you-go at GA
- Check pricing: https://developers.google.com/maps/billing-and-pricing/pricing

## License

MIT License - see [LICENSE](LICENSE)
