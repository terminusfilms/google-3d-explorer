/**
 * Google 3D Explorer
 *
 * Drone-like aerial exploration using Google Maps 3D tiles.
 * Interactive markers link to external URLs.
 *
 * https://github.com/terminusfilms/google-3d-explorer
 */

// Config is passed via window.config from index.html (required for Vite dynamic imports)
const config = window.config;

// ===========================================
// APPLICATION STATE
// ===========================================

let map3D = null;
let mapContainer = null;
let flightAnimationId = null;
let flightSpeed = config.flight.defaultSpeed;

// Range limits
const MIN_RANGE = 200;
const MAX_RANGE = 30000;  // Limit zoom out (increased for mobile portrait)

// Optional geographic bounds (soft limits - camera gets pushed back)
// Set config.bounds to null for unrestricted flight
const BOUNDS = config.bounds || null;

// Input state
const keys = {
    w: false, a: false, s: false, d: false,
    q: false, e: false,
    shift: false  // Sprint key
};

// Joystick state
let joystickInput = { x: 0, y: 0 };
let altitudeInput = 0;

// Mouse drag state
let isMouseDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
let mouseDeltaX = 0;
let mouseDeltaY = 0;

// Touch gesture state
let lastPinchDistance = 0;
let touchGesture = null;  // 'look', 'move', or null
let lastTouchX = 0;
let lastTouchY = 0;
let lastTwoFingerCenter = { x: 0, y: 0 };

// ===========================================
// INITIALIZATION
// ===========================================

export async function init() {
    try {
        const { Map3DElement, MapMode, Marker3DInteractiveElement } =
            await google.maps.importLibrary('maps3d');
        const { PinElement } = await google.maps.importLibrary('marker');

        // Detect mobile and orientation for appropriate zoom
        const isMobile = window.innerWidth < 768 || window.innerHeight < 500;
        const isPortrait = window.innerHeight > window.innerWidth;

        let initialRange = config.overview.range;  // Desktop default: 12000
        let initialCenter = config.overview.center;

        if (isMobile) {
            if (isPortrait) {
                // Portrait: zoom way out to show all hotspots
                initialRange = 30000;
                // Use config center, don't override with hardcoded coords
            } else {
                // Landscape: moderate zoom
                initialRange = 16000;
            }
        }

        map3D = new Map3DElement({
            center: initialCenter,
            range: Math.min(initialRange, MAX_RANGE),
            tilt: config.overview.tilt,
            heading: config.overview.heading,
            mode: MapMode.SATELLITE,
            defaultUIDisabled: true  // Hide compass and movement controls
        });

        mapContainer = document.getElementById('map');
        mapContainer.appendChild(map3D);

        // Hide loading when map loads
        map3D.addEventListener('gmp-centerchange', () => {
            document.getElementById('loading').classList.add('hidden');

            // Check if returning from a splat/pano - fly to that location's aerial view
            const returnLocationId = localStorage.getItem('aerialReturnLocation');
            if (returnLocationId) {
                localStorage.removeItem('aerialReturnLocation');  // Clear so refresh goes to overview
                const returnLocation = config.locations.find(l => l.id === returnLocationId);
                if (returnLocation) {
                    // Update nav to show this location
                    currentLocationIndex = config.locations.indexOf(returnLocation);
                    hasNavigatedToFirstLocation = true;
                    updateLocationDisplay();

                    // Fly to location's aerial view
                    const camera = returnLocation.camera || config.approach;
                    setTimeout(() => {
                        map3D.flyCameraTo({
                            endCamera: {
                                center: {
                                    lat: returnLocation.position.lat,
                                    lng: returnLocation.position.lng,
                                    altitude: camera.altitude || returnLocation.position.altitude || 0
                                },
                                range: camera.range,
                                tilt: camera.tilt,
                                heading: camera.heading
                            },
                            durationMillis: 1500
                        });
                    }, 500);  // Small delay to let map stabilize
                }
            }
        }, { once: true });

        // Create markers for each location
        for (const location of config.locations) {
            await createMarker(location, Marker3DInteractiveElement, PinElement);
        }

        // Setup click-to-preview dismiss handler
        setupPreviewDismiss();

        // Setup location nav
        setupLocationNav();

        // Event listeners
        document.getElementById('nav-prev').addEventListener('click', () => navigateLocations(-1));
        document.getElementById('nav-next').addEventListener('click', () => navigateLocations(1));
        document.getElementById('speed-slider').addEventListener('input', handleSpeedChange);

        // Keyboard
        document.addEventListener('keydown', handleKeydown);
        document.addEventListener('keyup', handleKeyup);

        // Wheel/pinch for zoom
        mapContainer.addEventListener('wheel', handleWheel, { passive: false });

        // Mouse drag for camera look
        setupMouseDrag();

        // Pinch-to-zoom for mobile
        setupPinchZoom();

        // Setup joysticks
        setupJoystick();
        // setupAltitudeJoystick();  // Commented out - altitude slider removed

        // Start flight loop immediately (always-on drone mode)
        startFlightLoop();

    } catch (error) {
        console.error('Error initializing map:', error);
        document.getElementById('loading').textContent =
            'Error loading map. Check your API key and console.';
    }
}

// ===========================================
// LOCATION NAV
// ===========================================

let currentLocationIndex = 0;
let hasNavigatedToFirstLocation = false;  // Track if we've left the overview

function setupLocationNav() {
    // Click on location name goes to destination
    const locationEl = document.getElementById('current-location');
    locationEl.addEventListener('click', () => {
        const location = config.locations[currentLocationIndex];
        if (location && location.url) {
            window.location.href = location.url;
        }
    });
    updateLocationDisplay();
}

function navigateLocations(direction) {
    // Hide preview panel when navigating via arrows
    if (previewPanel) {
        previewPanel.style.display = 'none';
    }
    selectedMarker = null;

    if (!hasNavigatedToFirstLocation) {
        // First arrow click: fly to current location without changing index
        hasNavigatedToFirstLocation = true;
        flyToCurrentLocation();
        return;
    }

    // Subsequent clicks: cycle through locations normally
    currentLocationIndex = (currentLocationIndex + direction + config.locations.length) % config.locations.length;
    updateLocationDisplay();
    flyToCurrentLocation();
}

function flyToCurrentLocation() {
    const location = config.locations[currentLocationIndex];
    if (!location || !map3D) return;

    // Use per-location camera settings if available, otherwise use global approach
    const camera = location.camera || config.approach;

    console.log('Flying to:', location.name);
    console.log('Target coords:', location.position);
    console.log('Camera settings:', camera);

    map3D.flyCameraTo({
        endCamera: {
            center: {
                lat: location.position.lat,
                lng: location.position.lng,
                altitude: camera.altitude || location.position.altitude || 0
            },
            range: camera.range,
            tilt: camera.tilt,
            heading: camera.heading
        },
        durationMillis: 2000
    });
    // Note: Google Maps 3D API doesn't reliably apply heading via flyCameraTo
}

function updateLocationDisplay() {
    const location = config.locations[currentLocationIndex];
    document.getElementById('current-location').textContent = location.name;
}

function goToLocation(index) {
    const location = config.locations[index];
    if (!location || !location.url) return;

    // Go directly to destination URL
    window.location.href = location.url;
}

// ===========================================
// MARKERS
// ===========================================

// Track selected marker for click-to-preview
let selectedMarker = null;
let previewPanel = null;

// Navigate to location and save for return
function navigateToLocation(location) {
    if (!location || !location.url) return;

    // Save location ID so we can return here from splat/pano
    localStorage.setItem('aerialReturnLocation', location.id);

    window.location.href = location.url;
}

async function createMarker(location, Marker3DInteractiveElement, PinElement) {
    const marker = new Marker3DInteractiveElement({
        position: location.position,
        altitudeMode: 'RELATIVE_TO_GROUND',
        extruded: true,
        title: location.name
    });

    // Different colors for splats vs panos
    const isPano = location.type === 'pano';
    const pin = new PinElement({
        background: isPano ? '#ff9500' : '#4a9eff',  // Orange for pano, blue for splat
        borderColor: '#ffffff',
        glyphColor: '#ffffff',
        scale: 1.2
    });

    marker.append(pin);

    // Click-to-preview: first click shows preview, second click navigates
    marker.addEventListener('gmp-click', (event) => {
        event.stopPropagation();

        if (selectedMarker === location.id) {
            // Second click - navigate to destination
            navigateToLocation(location);
        } else {
            // First click - show preview
            selectedMarker = location.id;
            showPreviewPanel(location);
        }
    });

    map3D.append(marker);
}

function showPreviewPanel(location) {
    if (!previewPanel) {
        previewPanel = document.createElement('div');
        previewPanel.id = 'preview-panel';
        previewPanel.style.cssText = `
            position: fixed;
            bottom: 80px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(0, 0, 0, 0.9);
            color: white;
            padding: 12px 20px;
            border-radius: 8px;
            font-size: 14px;
            z-index: 2000;
            text-align: center;
            cursor: pointer;
        `;
        document.body.appendChild(previewPanel);

        // Click panel to navigate
        previewPanel.addEventListener('click', () => {
            const loc = config.locations.find(l => l.id === selectedMarker);
            navigateToLocation(loc);
        });
    }

    previewPanel.innerHTML = `
        <div style="font-weight: bold; font-size: 16px; margin-bottom: 4px;">${location.name}</div>
        <div style="font-size: 12px; opacity: 0.8;">Click here to enter</div>
    `;
    previewPanel.style.display = 'block';
}

// Hide preview when clicking/tapping elsewhere
function setupPreviewDismiss() {
    function dismissPreview(target) {
        if (previewPanel && previewPanel.style.display !== 'none' && !target.closest('#preview-panel')) {
            // Check if click/tap was on map (not on marker or UI)
            if (target.closest('#map') && !target.closest('gmp-marker-3d-interactive')) {
                previewPanel.style.display = 'none';
                selectedMarker = null;
            }
        }
    }

    // Desktop click
    document.addEventListener('click', (e) => dismissPreview(e.target));

    // Mobile touch - dismiss on tap outside preview panel
    // Use a short delay to distinguish taps from pan/pinch gestures
    let touchStartTime = 0;
    let touchStartPos = { x: 0, y: 0 };

    document.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
            touchStartTime = Date.now();
            touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
    }, { passive: true });

    document.addEventListener('touchend', (e) => {
        if (e.changedTouches.length === 1) {
            const touch = e.changedTouches[0];
            const dx = Math.abs(touch.clientX - touchStartPos.x);
            const dy = Math.abs(touch.clientY - touchStartPos.y);
            const duration = Date.now() - touchStartTime;

            // Only dismiss on quick tap (< 300ms) with minimal movement (< 20px)
            if (duration < 300 && dx < 20 && dy < 20) {
                dismissPreview(touch.target);
            }
        }
    }, { passive: true });
}

// ===========================================
// DEBUG MODE
// ===========================================

let debugMode = false;
let debugPanel = null;

function toggleDebugMode() {
    debugMode = !debugMode;
    if (debugMode) {
        showDebugPanel();
    } else {
        hideDebugPanel();
    }
}

function showDebugPanel() {
    if (!debugPanel) {
        debugPanel = document.createElement('div');
        debugPanel.id = 'debug-panel';
        debugPanel.style.cssText = `
            position: fixed;
            top: 60px;
            right: 20px;
            background: rgba(0, 0, 0, 0.9);
            color: #0f0;
            padding: 15px;
            border-radius: 8px;
            font-family: monospace;
            font-size: 12px;
            z-index: 3000;
            min-width: 280px;
            user-select: text;
            -webkit-user-select: text;
        `;
        document.body.appendChild(debugPanel);
    }
    debugPanel.style.display = 'block';
    updateDebugPanel();
}

function hideDebugPanel() {
    if (debugPanel) {
        debugPanel.style.display = 'none';
    }
}

function updateDebugPanel() {
    if (!debugMode || !debugPanel || !map3D) return;

    const center = map3D.center;
    const lat = center?.lat?.toFixed(6) || 'N/A';
    const lng = center?.lng?.toFixed(6) || 'N/A';
    const alt = center?.altitude?.toFixed(1) || '0';
    const range = map3D.range?.toFixed(0) || 'N/A';
    const tilt = map3D.tilt?.toFixed(1) || 'N/A';
    const heading = map3D.heading?.toFixed(1) || 'N/A';

    debugPanel.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 10px; color: #fff;">
            📍 DEBUG MODE (press G to toggle)
        </div>
        <div>lat: <span style="color: #0ff;">${lat}</span></div>
        <div>lng: <span style="color: #0ff;">${lng}</span></div>
        <div>altitude: <span style="color: #0ff;">${alt}</span></div>
        <div>range: <span style="color: #0ff;">${range}</span></div>
        <div>tilt: <span style="color: #0ff;">${tilt}</span></div>
        <div>heading: <span style="color: #0ff;">${heading}</span></div>
        <div style="margin-top: 10px; font-size: 10px; color: #888;">
            Copy these values for config.js
        </div>
    `;
}

// Expose toggle for keyboard shortcut
window.toggleDebugMode = toggleDebugMode;

// ===========================================
// FLIGHT CONTROLS (Always Active)
// ===========================================

function startFlightLoop() {
    function flightUpdate() {
        updateFlightMovement();
        updateHUD();
        updateDebugPanel();  // Update debug info in real-time
        flightAnimationId = requestAnimationFrame(flightUpdate);
    }
    flightAnimationId = requestAnimationFrame(flightUpdate);
}

function updateFlightMovement() {
    // Sprint multiplier when shift is held
    const sprintMultiplier = keys.shift ? 2.5 : 1;
    const speedMultiplier = flightSpeed * 0.000000033 * sprintMultiplier;  // Forward/back/strafe

    // Get current values
    let heading = map3D.heading || 0;
    let tilt = map3D.tilt || 45;
    let range = map3D.range || 1000;
    let center = map3D.center;

    // Calculate movement direction based on heading
    const headingRad = (heading * Math.PI) / 180;

    // Forward/backward movement (W/S or joystick Y)
    let forwardInput = 0;
    if (keys.w) forwardInput += 1;
    if (keys.s) forwardInput -= 1;
    forwardInput += joystickInput.y;

    // Strafe left/right (A/D keys or joystick X)
    let strafeInput = 0;
    if (keys.a) strafeInput -= 1;
    if (keys.d) strafeInput += 1;
    strafeInput += joystickInput.x;

    // Altitude (Q/E or altitude joystick)
    let altInput = 0;
    if (keys.e) altInput += 1;
    if (keys.q) altInput -= 1;
    altInput += altitudeInput;

    // Apply mouse look (true pan - camera stays fixed, rotates in place)
    if (mouseDeltaX !== 0 || mouseDeltaY !== 0) {
        const mouseLookSpeed = 0.3;

        // In Google Maps 3D: camera is BEHIND center (opposite look direction)
        // Camera position = center - offset (offset points from camera toward center)
        const oldTiltRad = tilt * Math.PI / 180;
        const oldHeadingRad = heading * Math.PI / 180;
        const horizontalDist = range * Math.sin(oldTiltRad);
        const metersPerDegreeLat = 111000;
        const metersPerDegreeLng = 111000 * Math.cos(center.lat * Math.PI / 180);

        // Offset from camera TO center (direction camera is looking)
        const oldOffsetLat = horizontalDist * Math.cos(oldHeadingRad) / metersPerDegreeLat;
        const oldOffsetLng = horizontalDist * Math.sin(oldHeadingRad) / metersPerDegreeLng;

        // Camera world position = center - offset (camera is behind center)
        const cameraLat = center.lat - oldOffsetLat;
        const cameraLng = center.lng - oldOffsetLng;

        // Apply rotation changes
        heading += mouseDeltaX * mouseLookSpeed;
        if (heading < 0) heading += 360;
        if (heading >= 360) heading -= 360;

        tilt -= mouseDeltaY * mouseLookSpeed * 0.5;
        tilt = Math.max(0, Math.min(85, tilt));

        // Calculate NEW offset with new heading/tilt
        const newTiltRad = tilt * Math.PI / 180;
        const newHeadingRad = heading * Math.PI / 180;
        const newHorizontalDist = range * Math.sin(newTiltRad);

        const newOffsetLat = newHorizontalDist * Math.cos(newHeadingRad) / metersPerDegreeLat;
        const newOffsetLng = newHorizontalDist * Math.sin(newHeadingRad) / metersPerDegreeLng;

        // New center = camera + new offset (center is in front of camera)
        center = {
            lat: cameraLat + newOffsetLat,
            lng: cameraLng + newOffsetLng,
            altitude: center.altitude || 0
        };

        mouseDeltaX = 0;
        mouseDeltaY = 0;
    }

    // Apply forward/backward movement
    if (forwardInput !== 0) {
        const deltaLat = Math.cos(headingRad) * forwardInput * speedMultiplier * range;
        const deltaLng = Math.sin(headingRad) * forwardInput * speedMultiplier * range;

        center = {
            lat: center.lat + deltaLat,
            lng: center.lng + deltaLng,
            altitude: center.altitude || 0
        };
    }

    // Apply strafe (sideways) movement
    if (strafeInput !== 0) {
        // Strafe is perpendicular to heading (heading + 90 degrees)
        const strafeRad = headingRad + Math.PI / 2;
        const deltaLat = Math.cos(strafeRad) * strafeInput * speedMultiplier * range;
        const deltaLng = Math.sin(strafeRad) * strafeInput * speedMultiplier * range;

        center = {
            lat: center.lat + deltaLat,
            lng: center.lng + deltaLng,
            altitude: center.altitude || 0
        };
    }

    // Apply altitude change (uses same speed as WASD - scales with range)
    if (altInput !== 0) {
        // Convert to meters: 1 degree lat ≈ 111km, so multiply by ~111000
        const altitudeChange = altInput * speedMultiplier * range * 111000;
        const newAltitude = (center.altitude || 0) + altitudeChange;
        // Also adjust range when altitude changes
        range = Math.max(MIN_RANGE, Math.min(MAX_RANGE, range + altitudeChange));
        center = {
            lat: center.lat,
            lng: center.lng,
            altitude: Math.max(0, newAltitude)
        };
    }

    // Clamp range
    range = Math.max(MIN_RANGE, Math.min(MAX_RANGE, range));

    // Clamp to bounds if defined
    if (BOUNDS) {
        center = {
            lat: Math.max(BOUNDS.south, Math.min(BOUNDS.north, center.lat)),
            lng: Math.max(BOUNDS.west, Math.min(BOUNDS.east, center.lng)),
            altitude: center.altitude || 0
        };
    }

    // Update map
    map3D.heading = heading;
    map3D.tilt = tilt;
    map3D.range = range;
    map3D.center = center;
}

function updateHUD() {
    // Only speed display remains
    document.getElementById('hud-speed').textContent = flightSpeed + 'x';
}

function handleSpeedChange(e) {
    flightSpeed = parseInt(e.target.value);
    document.getElementById('hud-speed').textContent = flightSpeed + 'x';
}

function handleWheel(e) {
    e.preventDefault();

    if (!map3D) return;

    // Desktop scroll wheel zoom - gentler speed
    const zoomSpeed = 50;
    let range = map3D.range || 1000;

    if (e.deltaY > 0) {
        // Scroll down = zoom out
        range = Math.min(MAX_RANGE, range + zoomSpeed);
    } else {
        // Scroll up = zoom in
        range = Math.max(MIN_RANGE, range - zoomSpeed);
    }

    map3D.range = range;
}

// ===========================================
// MOUSE DRAG FOR CAMERA LOOK
// ===========================================

function setupMouseDrag() {
    const mapEl = document.getElementById('map');

    function handleMouseDown(e) {
        // Only start drag on left mouse button and not on UI elements
        if (e.button !== 0) return;
        if (e.target.closest('#joystick-container, #altitude-container, #flight-hud, #location-nav, #controls-panel, #speed-control')) return;

        isMouseDragging = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        mapEl.style.cursor = 'grabbing';
    }

    function handleMouseMove(e) {
        if (!isMouseDragging) return;

        mouseDeltaX = e.clientX - lastMouseX;
        mouseDeltaY = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    }

    function handleMouseUp() {
        isMouseDragging = false;
        mouseDeltaX = 0;
        mouseDeltaY = 0;
        mapEl.style.cursor = 'grab';
    }

    mapEl.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    // Set initial cursor
    mapEl.style.cursor = 'grab';
}

// ===========================================
// TOUCH CONTROLS (Mobile)
// ===========================================

function setupPinchZoom() {
    const mapEl = document.getElementById('map');

    function getDistance(touches) {
        const dx = touches[0].clientX - touches[1].clientX;
        const dy = touches[0].clientY - touches[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }

    function isOnUI(touch) {
        const el = document.elementFromPoint(touch.clientX, touch.clientY);
        return el && el.closest('#joystick-container, #altitude-container, #location-nav, #speed-control, #preview-panel');
    }

    function getCenter(touches) {
        return {
            x: (touches[0].clientX + touches[1].clientX) / 2,
            y: (touches[0].clientY + touches[1].clientY) / 2
        };
    }

    mapEl.addEventListener('touchstart', (e) => {
        // Ignore touches on UI elements
        if (e.touches.length >= 1 && isOnUI(e.touches[0])) return;

        if (e.touches.length === 1) {
            // Single finger = look around (heading/tilt)
            touchGesture = 'look';
            lastTouchX = e.touches[0].clientX;
            lastTouchY = e.touches[0].clientY;
        } else if (e.touches.length === 2) {
            // Two fingers = move camera + zoom
            touchGesture = 'move';
            lastPinchDistance = getDistance(e.touches);
            lastTwoFingerCenter = getCenter(e.touches);
            e.preventDefault();
        }
    }, { passive: false });

    mapEl.addEventListener('touchmove', (e) => {
        if (!map3D || !touchGesture) return;

        if (touchGesture === 'look' && e.touches.length === 1) {
            // Single finger drag = look around (heading/tilt)
            const touch = e.touches[0];
            const deltaX = touch.clientX - lastTouchX;
            const deltaY = touch.clientY - lastTouchY;

            // Feed into the flight loop's mouse look system
            mouseDeltaX = deltaX;
            mouseDeltaY = deltaY;

            lastTouchX = touch.clientX;
            lastTouchY = touch.clientY;
            e.preventDefault();

        } else if (touchGesture === 'move' && e.touches.length === 2) {
            // Two fingers = move camera position + pinch zoom
            e.preventDefault();

            const currentDistance = getDistance(e.touches);
            const currentCenter = getCenter(e.touches);

            // Pinch zoom
            const pinchDelta = currentDistance - lastPinchDistance;
            let range = map3D.range || 1000;
            const zoomSpeed = 40;

            if (pinchDelta > 0) {
                range = Math.max(MIN_RANGE, range - pinchDelta * zoomSpeed);
            } else {
                range = Math.min(MAX_RANGE, range - pinchDelta * zoomSpeed);
            }
            map3D.range = range;
            lastPinchDistance = currentDistance;

            // Two finger drag = move camera position
            const dragX = currentCenter.x - lastTwoFingerCenter.x;
            const dragY = currentCenter.y - lastTwoFingerCenter.y;

            const panSpeed = 0.000000015 * range;
            const center = map3D.center;
            const newLat = center.lat + dragY * panSpeed;
            const newLng = center.lng - dragX * panSpeed;

            // Clamp to bounds if defined
            if (BOUNDS) {
                map3D.center = {
                    lat: Math.max(BOUNDS.south, Math.min(BOUNDS.north, newLat)),
                    lng: Math.max(BOUNDS.west, Math.min(BOUNDS.east, newLng)),
                    altitude: center.altitude || 0
                };
            } else {
                map3D.center = { lat: newLat, lng: newLng, altitude: center.altitude || 0 };
            }

            lastTwoFingerCenter = currentCenter;
        }
    }, { passive: false });

    mapEl.addEventListener('touchend', (e) => {
        if (e.touches.length === 0) {
            touchGesture = null;
            lastPinchDistance = 0;
        } else if (e.touches.length === 1) {
            // Went from 2 fingers to 1 - switch to look
            touchGesture = 'look';
            lastTouchX = e.touches[0].clientX;
            lastTouchY = e.touches[0].clientY;
        }
    });
}

// ===========================================
// VIRTUAL JOYSTICK
// ===========================================

function setupJoystick() {
    const base = document.getElementById('joystick-base');
    const stick = document.getElementById('joystick-stick');

    let isDragging = false;
    const maxDistance = 25;

    function handleStart(e) {
        isDragging = true;
        e.preventDefault();
    }

    function handleMove(e) {
        if (!isDragging) return;
        e.preventDefault();

        const rect = base.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        let clientX, clientY;
        if (e.touches) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        } else {
            clientX = e.clientX;
            clientY = e.clientY;
        }

        let deltaX = clientX - centerX;
        let deltaY = centerY - clientY; // Invert Y

        // Limit to circle
        const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
        if (distance > maxDistance) {
            deltaX = (deltaX / distance) * maxDistance;
            deltaY = (deltaY / distance) * maxDistance;
        }

        // Update stick position
        stick.style.transform = `translate(calc(-50% + ${deltaX}px), calc(-50% - ${deltaY}px))`;

        // Update input (-1 to 1)
        joystickInput.x = deltaX / maxDistance;
        joystickInput.y = deltaY / maxDistance;
    }

    function handleEnd() {
        isDragging = false;
        stick.style.transform = 'translate(-50%, -50%)';
        joystickInput = { x: 0, y: 0 };
    }

    // Touch events
    stick.addEventListener('touchstart', handleStart);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);

    // Mouse events (for desktop)
    stick.addEventListener('mousedown', handleStart);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
}

function setupAltitudeJoystick() {
    const base = document.getElementById('altitude-base');
    const stick = document.getElementById('altitude-stick');

    let isDragging = false;
    const maxDistance = 28;

    function handleStart(e) {
        isDragging = true;
        e.preventDefault();
    }

    function handleMove(e) {
        if (!isDragging) return;
        e.preventDefault();

        const rect = base.getBoundingClientRect();
        const centerY = rect.top + rect.height / 2;

        let clientY;
        if (e.touches) {
            clientY = e.touches[0].clientY;
        } else {
            clientY = e.clientY;
        }

        let deltaY = centerY - clientY;
        deltaY = Math.max(-maxDistance, Math.min(maxDistance, deltaY));

        stick.style.transform = `translate(-50%, calc(-50% - ${deltaY}px))`;
        altitudeInput = deltaY / maxDistance;
    }

    function handleEnd() {
        isDragging = false;
        stick.style.transform = 'translate(-50%, -50%)';
        altitudeInput = 0;
    }

    stick.addEventListener('touchstart', handleStart);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);

    stick.addEventListener('mousedown', handleStart);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
}

// ===========================================
// KEYBOARD HANDLING
// ===========================================

function handleKeydown(e) {
    // Shift key for sprint
    if (e.key === 'Shift') {
        keys.shift = true;
        return;
    }

    // G key toggles debug mode
    if (e.key.toLowerCase() === 'g') {
        toggleDebugMode();
        return;
    }

    // Flight controls (always active)
    const key = e.key.toLowerCase();
    if (keys.hasOwnProperty(key)) {
        keys[key] = true;
        e.preventDefault();
        return;
    }

    // Arrow keys
    if (keys.hasOwnProperty(e.key)) {
        keys[e.key] = true;
        e.preventDefault();
        return;
    }
}

function handleKeyup(e) {
    // Shift key
    if (e.key === 'Shift') {
        keys.shift = false;
        return;
    }

    const key = e.key.toLowerCase();
    if (keys.hasOwnProperty(key)) {
        keys[key] = false;
    }
    if (keys.hasOwnProperty(e.key)) {
        keys[e.key] = false;
    }
}

// ===========================================
// EXPOSE FOR HTML
// ===========================================

window.initGoogleExplorer = init;
