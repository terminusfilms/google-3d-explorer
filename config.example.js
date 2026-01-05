/**
 * Google 3D Explorer Configuration
 *
 * Copy this file to config.js and add your Google Maps API key.
 * Get your API key at: https://console.cloud.google.com/google/maps-apis
 *
 * Required APIs:
 * - Maps JavaScript API
 * - Map Tiles API (for 3D tiles)
 */

export const config = {
    // Google Maps API key - REQUIRED
    // Get yours at: https://console.cloud.google.com/google/maps-apis/credentials
    apiKey: 'YOUR_GOOGLE_MAPS_API_KEY',

    // Starting camera position (overview)
    overview: {
        center: { lat: 37.7749, lng: -122.4194, altitude: 0 },  // San Francisco
        range: 12000,    // Distance from center in meters
        tilt: 55,        // Camera tilt (0 = straight down, 90 = horizon)
        heading: -20     // Compass heading in degrees
    },

    // Default camera settings when flying to a location
    approach: {
        range: 500,
        tilt: 45,
        heading: 0
    },

    // Flight mode settings
    flight: {
        defaultSpeed: 1,
        minSpeed: 1,
        maxSpeed: 4
    },

    // Optional: Restrict flight to a geographic area
    // Set to null for unrestricted flight
    bounds: {
        north: 37.85,    // San Francisco Bay Area
        south: 37.65,
        east: -122.30,
        west: -122.55
    },

    // Locations with interactive markers
    // Each location creates a clickable marker on the map
    locations: [
        {
            id: 'golden-gate',
            name: 'Golden Gate Bridge',
            type: 'splat',  // 'splat' = blue marker, 'pano' = orange marker
            description: 'Iconic suspension bridge',
            position: { lat: 37.8199, lng: -122.4783, altitude: 67 },
            camera: { range: 800, tilt: 60, heading: 45, altitude: 200 },
            url: 'https://example.com/golden-gate/'  // URL to navigate to on click
        },
        {
            id: 'alcatraz',
            name: 'Alcatraz Island',
            type: 'pano',
            description: 'Former federal prison',
            position: { lat: 37.8267, lng: -122.4230, altitude: 40 },
            camera: { range: 600, tilt: 55, heading: 180, altitude: 150 },
            url: 'https://example.com/alcatraz/'
        },
        {
            id: 'transamerica',
            name: 'Transamerica Pyramid',
            type: 'splat',
            description: 'Distinctive downtown skyscraper',
            position: { lat: 37.7952, lng: -122.4028, altitude: 260 },
            camera: { range: 400, tilt: 65, heading: 0, altitude: 350 },
            url: 'https://example.com/transamerica/'
        }
    ]
};
