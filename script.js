// Application state
let signInEnabled = false;
let signInWindow = { start: null, end: null };
let members = []; // Meeting members
let volunteerSessions = []; // Volunteer sessions (with sign-in/out)
let activeVolunteers = []; // Currently signed-in volunteers
let signedInDevices = [];
let geofenceEnabled = false;
let allowedLocation = null;
let currentLocation = null;
let geofenceDistance = 100; // Adjustable geofence distance in meters
let locationDescription = ''; // Meeting location description
let memberProfiles = {}; // Store additional member information
let attendanceHistory = []; // Store historical attendance data
let blacklistedIds = []; // Store blacklisted student IDs
let systemSettings = {
    sessionTimeout: 60,
    securityPolicy: 'standard'
};
let alertSettings = {
    suspiciousActivity: true,
    geofenceViolations: true,
    deviceAnomalies: true,
    systemHealth: true
};
let activeAlerts = [];
let alertHistory = [];
let systemHealthStatus = {
    serverConnected: true,
    lastHeartbeat: Date.now(),
    connectionQuality: 'good'
};
const OFFICER_CODE = 'CHOC12345'; // Change this to your desired code
const ADMIN_CODE = 'Alcremie2026'; // Administration access code

// Test function to ensure JavaScript is working
function testFunction() {
    console.log('✅ JavaScript is working');
    alert('JavaScript is working!');
}

// Make sure showOfficerModal is available globally
window.showOfficerModal = function () {
    console.log('🔐 showOfficerModal called');
    try {
        const modal = document.getElementById('officer-modal');
        const codeInput = document.getElementById('officer-code');

        if (modal) {
            modal.style.display = 'block';
            console.log('✅ Officer modal opened');
        } else {
            console.error('❌ Officer modal not found');
            alert('Error: Officer modal not found');
            return;
        }

        if (codeInput) {
            codeInput.focus();
        } else {
            console.error('❌ Officer code input not found');
        }
    } catch (error) {
        console.error('❌ Error opening officer modal:', error);
        alert('Error opening modal: ' + error.message);
    }
};

// WebSocket connection
let socket = null;

// Initialize WebSocket connection
function initializeSocket() {
    // Check if Socket.IO is available
    if (typeof io === 'undefined') {
        console.log('⚠️ Socket.IO not available - server not running');
        showMessage('Server not running - some features may not work', 'error');
        return;
    }

    try {
        // Connect to current domain (works for both localhost and deployed URL)
        socket = io();

        console.log('🔗 Attempting to connect to server...');

    } catch (error) {
        console.log('⚠️ Failed to connect to server:', error);
        showMessage('Failed to connect to server', 'error');
    }

    // Handle connection
    socket.on('connect', () => {
        console.log('🔗 Connected to CHOC server');
        showMessage('🌐 Connected - Real-time sync active across all devices', 'success');

        // Update connection status in header
        const statusBar = document.getElementById('status-bar');
        if (statusBar) {
            statusBar.style.borderColor = '#10b981';
        }

        // Update connection indicator and system health
        updateConnectionStatus(true);
        updateSystemHealth(true);
    });

    // Handle connection errors
    socket.on('connect_error', (error) => {
        console.log('❌ Connection error:', error);
        showMessage('Connection error - Please check if server is running', 'error');
        updateConnectionStatus(false);
        updateSystemHealth(false);
    });

    // Handle data sync from server
    socket.on('sync-data', (data) => {
        console.log('📡 Data synced from server:', data);

        // Update local state
        signInEnabled = data.settings.enabled;
        signInWindow = { start: data.settings.startTime, end: data.settings.endTime };
        geofenceEnabled = data.geofenceEnabled;
        if (data.geofenceDistance) {
            geofenceDistance = data.geofenceDistance;
            // Update slider if it exists
            const slider = document.getElementById('distance-slider');
            const valueDisplay = document.getElementById('distance-value');
            if (slider) slider.value = geofenceDistance;
            if (valueDisplay) valueDisplay.textContent = geofenceDistance;
        }
        allowedLocation = data.meetingLocation;
        members = data.members;
        volunteerSessions = data.volunteerSessions || [];
        activeVolunteers = data.activeVolunteers || [];
        signedInDevices = data.signedInDevices;

        // Update location description if available
        if (data.locationDescription !== undefined) {
            locationDescription = data.locationDescription;
        }

        // Update new admin data
        if (data.memberProfiles) {
            memberProfiles = data.memberProfiles;
        }
        if (data.blacklistedIds) {
            blacklistedIds = data.blacklistedIds;
        }
        if (data.systemSettings) {
            systemSettings = data.systemSettings;
        }
        if (data.alerts) {
            // Merge server alerts with local alerts
            data.alerts.forEach(serverAlert => {
                if (!alertHistory.find(a => a.id === serverAlert.id)) {
                    alertHistory.push(serverAlert);
                    if (!serverAlert.acknowledged) {
                        activeAlerts.push(serverAlert);
                    }
                }
            });
            updateAlertCounter();
        }
        if (data.alertSettings) {
            alertSettings = { ...alertSettings, ...data.alertSettings };
        }

        // Update UI
        updateClock();
        updateLocationStatus();
        updateLocationDescriptionDisplay();
        updateSignInWindowDisplay();
        updateVolunteerCountDisplay();
        updateButtonAvailability(); // Update button states when data syncs

        // Show sync indicator
        const syncIndicator = document.getElementById('sync-indicator');
        if (syncIndicator) {
            syncIndicator.style.display = 'inline';
            setTimeout(() => {
                syncIndicator.style.display = 'none';
            }, 2000);
        }
    });

    // Handle sign-in success
    socket.on('signin-success', (message) => {
        showMessage(message, 'success');

        // Run enhanced alert checks for meeting sign-ins
        const lastMember = members[members.length - 1];
        if (lastMember) {
            enhancedMemberSignIn(lastMember);
        }

        // Reset appropriate form based on current page
        const currentPage = getCurrentVisiblePage();

        if (currentPage === 'meeting-signin') {
            // Reset meeting form and return to main menu
            document.getElementById('meeting-signin-form').reset();
            setTimeout(() => {
                showPage('main-menu');
            }, 2000);
        } else if (currentPage === 'volunteer-signin') {
            // Reset volunteer form and return to main menu to show status
            document.getElementById('volunteer-signin-form').reset();
            document.getElementById('volunteer-check-id').value = '';
            document.getElementById('volunteer-signin-form-container').classList.add('hidden');
            document.getElementById('volunteer-signout-form-container').classList.add('hidden');

            // Return to main menu to show volunteer status
            setTimeout(() => {
                showPage('main-menu');
                updateVolunteerCountDisplay(); // Update the counter immediately
            }, 2000);
        }
    });

    // Handle sign-in errors
    socket.on('signin-error', (message) => {
        showMessage(message, 'error');
    });

    // Handle backup ready
    socket.on('backup-ready', (data) => {
        const blob = new Blob([data.data], { type: 'application/json' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = data.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        showMessage('Backup downloaded successfully', 'success');
    });

    // Handle restore responses
    socket.on('restore-success', (message) => {
        showMessage(message, 'success');
    });

    socket.on('restore-error', (message) => {
        showMessage(message, 'error');
    });

    // Handle alert broadcasts
    socket.on('alert-broadcast', (alert) => {
        // Add to local alert arrays if not already present
        if (!activeAlerts.find(a => a.id === alert.id)) {
            activeAlerts.push(alert);
            alertHistory.push(alert);
            updateAlertCounter();
            showAlertNotification(alert);
        }
    });

    socket.on('alert-acknowledged', (alertId) => {
        const alert = activeAlerts.find(a => a.id == alertId);
        if (alert) {
            alert.acknowledged = true;
        }
        const historyAlert = alertHistory.find(a => a.id == alertId);
        if (historyAlert) {
            historyAlert.acknowledged = true;
        }
        updateAlertCounter();
    });

    socket.on('alerts-cleared', () => {
        activeAlerts.forEach(alert => alert.acknowledged = true);
        alertHistory.forEach(alert => alert.acknowledged = true);
        updateAlertCounter();
    });

    // Handle disconnection
    socket.on('disconnect', () => {
        console.log('❌ Disconnected from server');
        showMessage('❌ Connection lost - Please refresh the page', 'error');

        // Update connection status in header
        const statusBar = document.getElementById('status-bar');
        if (statusBar) {
            statusBar.style.borderColor = '#dc2626';
        }

        // Update connection indicator and system health
        updateConnectionStatus(false);
        updateSystemHealth(false);
    });

    // Handle reconnection
    socket.on('reconnect', () => {
        console.log('🔗 Reconnected to server');
        showMessage('Reconnected to server', 'success');
        updateConnectionStatus(true);
    });
}

// Generate unique device ID
function getDeviceId() {
    let deviceId = localStorage.getItem('choc-device-id');
    if (!deviceId) {
        deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('choc-device-id', deviceId);
    }
    return deviceId;
}

// Check if current device has already signed in
function hasDeviceSignedIn() {
    const deviceId = getDeviceId();
    return signedInDevices.includes(deviceId);
}

// Geolocation functions
function getCurrentLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error('Geolocation is not supported by this browser'));
            return;
        }

        // Safari-specific detection
        const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

        // Safari requires HTTPS for location access
        if ((isSafari || isIOS) && location.protocol !== 'https:' && location.hostname !== 'localhost') {
            reject(new Error('Safari requires HTTPS for location access'));
            return;
        }

        const options = {
            enableHighAccuracy: true,
            timeout: isSafari || isIOS ? 20000 : 15000, // Longer timeout for Safari
            maximumAge: isSafari || isIOS ? 60000 : 30000 // Longer cache for Safari
        };

        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy
                });
            },
            (error) => {
                let errorMessage = 'Location access denied';
                switch (error.code) {
                    case error.PERMISSION_DENIED:
                        if (isSafari || isIOS) {
                            errorMessage = 'Safari blocked location. Check Settings > Safari > Location Services';
                        } else {
                            errorMessage = 'Location access denied by user';
                        }
                        break;
                    case error.POSITION_UNAVAILABLE:
                        errorMessage = 'Location information unavailable';
                        break;
                    case error.TIMEOUT:
                        errorMessage = isSafari || isIOS ? 'Safari location timeout. Try again.' : 'Location request timed out';
                        break;
                }
                reject(new Error(errorMessage));
            },
            options
        );
    });
}

async function requestLocationPermission() {
    const requestBtn = document.getElementById('location-request-btn');
    const locationStatusEl = document.getElementById('location-status-text');

    try {
        if (requestBtn) {
            requestBtn.textContent = '📍 Getting location...';
            requestBtn.disabled = true;
        }

        showMessage('Getting your location...', 'info');
        const location = await getCurrentLocation();
        currentLocation = location;

        // Load geofence settings to check if location matters
        const savedGeofenceEnabled = localStorage.getItem('choc-geofence-enabled');
        const savedLocation = localStorage.getItem('choc-meeting-location');

        if (savedGeofenceEnabled) {
            geofenceEnabled = JSON.parse(savedGeofenceEnabled);
        }
        if (savedLocation) {
            allowedLocation = JSON.parse(savedLocation);
        }

        console.log('Location obtained:', {
            currentLocation,
            geofenceEnabled,
            allowedLocation,
            isWithinGeofence: isWithinGeofence()
        });

        updateLocationStatus();

        if (geofenceEnabled && allowedLocation) {
            if (isWithinGeofence()) {
                showMessage('Great! You are at the meeting location.', 'success');
            } else {
                const distance = Math.round(calculateDistance(
                    currentLocation.latitude,
                    currentLocation.longitude,
                    allowedLocation.latitude,
                    allowedLocation.longitude
                ));
                showMessage(`You are ${distance}m from the meeting location. Please move closer to sign in.`, 'error');
            }
        } else {
            showMessage('Location detected! Geofencing is not currently enabled.', 'info');
        }

        if (requestBtn) {
            requestBtn.textContent = '📍 Refresh Location';
            requestBtn.disabled = false;
            requestBtn.style.display = 'inline-block'; // Always keep button visible
        }

        // Update button availability after location obtained
        updateButtonAvailability();

    } catch (error) {
        console.log('Location error:', error.message);
        showMessage(`Location access: ${error.message}. Click the location button to try again.`, 'info');

        if (requestBtn) {
            requestBtn.textContent = '📍 Enable Location Access';
            requestBtn.disabled = false;
            requestBtn.style.display = 'inline-block'; // Always keep button visible
        }
        if (locationStatusEl) {
            locationStatusEl.textContent = `Location: Click button to enable 📍`;
            locationStatusEl.style.color = '#d97706';
        }

        // Update button availability after location change
        updateButtonAvailability();
    }
}

function showLocationError(errorMessage) {
    const locationStatusEl = document.getElementById('location-status-text');
    const requestBtn = document.getElementById('location-request-btn');

    if (locationStatusEl) {
        locationStatusEl.textContent = `Location: ${errorMessage} ❌`;
        locationStatusEl.style.color = '#dc2626';
    }

    if (requestBtn) {
        requestBtn.style.display = 'inline-block'; // Always keep button visible
        requestBtn.textContent = '📍 Try Location Again';
        requestBtn.style.cursor = 'pointer';
        requestBtn.disabled = false;
    }
}

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
}

function isWithinGeofence() {
    if (!geofenceEnabled || !allowedLocation || !currentLocation) {
        console.log('⚠️ Geofencing bypassed:', {
            geofenceEnabled,
            hasAllowedLocation: !!allowedLocation,
            hasCurrentLocation: !!currentLocation
        });
        return true; // Allow if geofencing is disabled or no location set
    }

    const distance = calculateDistance(
        currentLocation.latitude,
        currentLocation.longitude,
        allowedLocation.latitude,
        allowedLocation.longitude
    );

    console.log('📍 Distance check:', {
        distance: Math.round(distance) + 'm',
        maxAllowed: geofenceDistance + 'm',
        withinRange: distance <= geofenceDistance
    });

    return distance <= geofenceDistance;
}

function initializeLocationStatus() {
    const locationStatusEl = document.getElementById('location-status-text');
    const requestBtn = document.getElementById('location-request-btn');

    // Load geofence settings first
    const savedGeofenceEnabled = localStorage.getItem('choc-geofence-enabled');
    if (savedGeofenceEnabled) {
        geofenceEnabled = JSON.parse(savedGeofenceEnabled);
    }

    const savedLocation = localStorage.getItem('choc-meeting-location');
    if (savedLocation) {
        allowedLocation = JSON.parse(savedLocation);
    }

    // Safari detection
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const needsHTTPS = (isSafari || isIOS) && location.protocol !== 'https:' && location.hostname !== 'localhost';

    // Debug info
    console.log('Location Debug:', {
        geofenceEnabled,
        allowedLocation,
        hasLocationSupport: !!navigator.geolocation,
        isSafari,
        isIOS,
        needsHTTPS,
        protocol: location.protocol
    });

    // Always show the button if we have geolocation support - let users enable it
    if (navigator.geolocation) {
        if (locationStatusEl) {
            if (needsHTTPS) {
                locationStatusEl.textContent = 'Location: Safari needs HTTPS ⚠️';
                locationStatusEl.style.color = '#d97706';
            } else if (isSafari || isIOS) {
                locationStatusEl.textContent = 'Location: Tap to enable (Safari) 📍';
                locationStatusEl.style.color = '#d97706';
            } else {
                locationStatusEl.textContent = 'Location: Tap to check location 📍';
                locationStatusEl.style.color = '#d97706';
            }
        }
        if (requestBtn) {
            requestBtn.style.display = 'inline-block';
            requestBtn.style.cursor = 'pointer';
            if (needsHTTPS) {
                requestBtn.textContent = '⚠️ HTTPS Required';
                requestBtn.disabled = true;
            } else if (isSafari || isIOS) {
                requestBtn.textContent = '📍 Enable Safari Location';
            }
        }
    } else {
        if (locationStatusEl) {
            locationStatusEl.textContent = 'Location: Not supported on this device ❌';
            locationStatusEl.style.color = '#dc2626';
        }
        if (requestBtn) {
            requestBtn.style.display = 'none';
        }
    }

    // Try to update location after initialization
    setTimeout(updateLocationStatus, 1000);

    // Auto-request location if geofencing is enabled and we don't have current location
    if (geofenceEnabled && !currentLocation && navigator.geolocation) {
        console.log('🔍 Geofencing enabled - auto-requesting location');
        setTimeout(() => {
            requestLocationPermission();
        }, 2000);
    }
}

async function updateLocationStatus() {
    const locationStatusEl = document.getElementById('location-status-text');
    const requestBtn = document.getElementById('location-request-btn');

    // If geofencing is disabled, don't try to get location
    if (!geofenceEnabled) {
        if (locationStatusEl) {
            locationStatusEl.textContent = 'Location: Geofencing disabled 🔓';
            locationStatusEl.style.color = '#64748b';
        }
        if (requestBtn) {
            requestBtn.style.display = 'none';
        }
        return;
    }

    try {
        currentLocation = await getCurrentLocation();

        if (locationStatusEl) {
            if (isWithinGeofence()) {
                locationStatusEl.textContent = 'Location: Arrived ✅';
                locationStatusEl.style.color = '#059669';
            } else {
                const distance = allowedLocation && currentLocation ?
                    Math.round(calculateDistance(
                        currentLocation.latitude,
                        currentLocation.longitude,
                        allowedLocation.latitude,
                        allowedLocation.longitude
                    )) : 'unknown';

                locationStatusEl.textContent = `Location: ${distance}m from meeting area ❌`;
                locationStatusEl.style.color = '#dc2626';
            }
        }

        if (requestBtn) {
            requestBtn.style.display = 'none';
        }

        // Update button availability when location changes
        updateButtonAvailability();

    } catch (error) {
        console.log('Location error:', error.message);
        showLocationError('Permission needed');

        if (requestBtn) {
            requestBtn.style.display = 'inline-block';
        }
    }
}

// Initialize app
document.addEventListener('DOMContentLoaded', function () {
    console.log('🔧 DOM loaded, initializing app...');

    // Test if functions are defined
    console.log('showOfficerModal function exists:', typeof showOfficerModal === 'function');

    // Initialize page navigation - show main menu only
    showPage('main-menu');
    console.log('✅ Page navigation initialized - main menu visible');

    // Initialize WebSocket connection - REQUIRED for functionality
    try {
        initializeSocket();
    } catch (error) {
        console.error('Socket initialization error:', error);
    }

    // Load geofence distance setting
    try {
        loadGeofenceDistance();
    } catch (error) {
        console.error('Geofence distance loading error:', error);
    }

    // Start clock immediately and set up interval
    try {
        updateClockAndDisplay();
        setInterval(updateClockAndDisplay, 1000);
    } catch (error) {
        console.error('Clock initialization error:', error);
    }

    // Initialize sign-in window display
    try {
        initializeSignInWindowDisplay();
    } catch (error) {
        console.error('Sign-in window display error:', error);
    }

    // Test clock element
    setTimeout(() => {
        const timeElement = document.getElementById('current-time');
        if (!timeElement || !timeElement.textContent) {
            console.error('Clock not working - element missing or empty');
        } else {
            console.log('Clock working properly:', timeElement.textContent);
        }
    }, 2000);

    updateUI();

    // Initialize location status immediately
    initializeLocationStatus();
    setInterval(updateLocationStatus, 30000); // Update location every 30 seconds

    // For testing without server - auto-request location after 3 seconds
    setTimeout(() => {
        console.log('🧪 Testing mode - requesting location automatically');
        if (navigator.geolocation) {
            requestLocationPermission();
        }
    }, 3000);

    // Initialize location description display
    updateLocationDescriptionDisplay();

    // Initialize alert system
    initializeAlertSystem();

    // Modal close functionality
    try {
        const closeBtn = document.querySelector('.close');
        if (closeBtn) {
            closeBtn.onclick = function () {
                document.getElementById('officer-modal').style.display = 'none';
            };
        } else {
            console.error('Close button not found');
        }
    } catch (error) {
        console.error('Modal close setup error:', error);
    }

    // Close modal when clicking outside
    try {
        window.onclick = function (event) {
            const modal = document.getElementById('officer-modal');
            if (event.target === modal) {
                modal.style.display = 'none';
            }
        };
    } catch (error) {
        console.error('Modal outside click setup error:', error);
    }

    // Form submission handlers
    document.getElementById('meeting-signin-form').onsubmit = function (e) {
        e.preventDefault();
        submitMemberSignIn();
    };

    document.getElementById('volunteer-signin-form').onsubmit = function (e) {
        e.preventDefault();
        submitVolunteerSignIn();
    };

    document.getElementById('volunteer-signout-form').onsubmit = function (e) {
        e.preventDefault();
        submitVolunteerSignOut();
    };

    // Make functions globally available for HTML onclick handlers
    window.showVolunteerSignIn = showVolunteerSignIn;
    window.requestLocationPermission = requestLocationPermission;
    window.showMeetingSignIn = showMeetingSignIn;
    window.checkVolunteerStatus = checkVolunteerStatus;
    window.showOfficerModal = showOfficerModal;
    window.verifyOfficer = verifyOfficer;
    window.backToMainMenu = backToMainMenu;

    console.log('✅ All functions exposed globally');
});

function updateClock() {
    const now = new Date();
    const timeString = now.toLocaleTimeString();
    const timeElement = document.getElementById('current-time');

    if (timeElement) {
        timeElement.textContent = timeString;
        console.log('Clock updated:', timeString);
    } else {
        console.error('Clock element not found!');
    }

    // Update device status
    const deviceStatusEl = document.getElementById('device-status-text');
    if (deviceStatusEl) {
        if (hasDeviceSignedIn()) {
            deviceStatusEl.textContent = 'Device Status: Already signed in ✅';
            deviceStatusEl.style.color = '#059669';
        } else {
            deviceStatusEl.textContent = 'Device Status: Ready to sign in 🟡';
            deviceStatusEl.style.color = '#d97706';
        }
    }

    // Update volunteer count display
    updateVolunteerCountDisplay();

    // Update button availability
    updateButtonAvailability();
}

function updateButtonAvailability() {
    const now = new Date();
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
        now.getMinutes().toString().padStart(2, '0');

    // Check sign-in window conditions
    const isInWindow = signInWindow.start && signInWindow.end && signInEnabled &&
        currentTime >= signInWindow.start && currentTime <= signInWindow.end;

    // Check device conditions
    const deviceAllowed = !hasDeviceSignedIn();

    // Check location conditions
    const locationAllowed = !geofenceEnabled || isWithinGeofence();

    // Determine if sign-ins are available
    const signInAvailable = isInWindow && deviceAllowed && locationAllowed;

    // Update meeting button
    const meetingBtn = document.getElementById('meeting-btn');
    if (meetingBtn) {
        if (signInAvailable) {
            meetingBtn.disabled = false;
            meetingBtn.style.background = 'linear-gradient(135deg, #3b82f6, #1d4ed8)';
            meetingBtn.style.opacity = '1';
            meetingBtn.style.cursor = 'pointer';
            meetingBtn.style.pointerEvents = 'auto';
        } else {
            meetingBtn.disabled = true;
            meetingBtn.style.background = '#9ca3af';
            meetingBtn.style.opacity = '0.6';
            meetingBtn.style.cursor = 'not-allowed';
            meetingBtn.style.pointerEvents = 'none'; // Prevent all click events
        }
    }

    // Update volunteer button (same conditions as meeting)
    const volunteerBtn = document.getElementById('volunteer-btn');
    if (volunteerBtn) {
        if (signInAvailable) {
            volunteerBtn.disabled = false;
            volunteerBtn.style.background = 'linear-gradient(135deg, #10b981, #047857)';
            volunteerBtn.style.opacity = '1';
            volunteerBtn.style.cursor = 'pointer';
            volunteerBtn.style.pointerEvents = 'auto';
        } else {
            volunteerBtn.disabled = true;
            volunteerBtn.style.background = '#9ca3af';
            volunteerBtn.style.opacity = '0.6';
            volunteerBtn.style.cursor = 'not-allowed';
            volunteerBtn.style.pointerEvents = 'none'; // Prevent all click events
        }
    }

    // Update sign-in status text
    const signInStatusEl = document.getElementById('sign-in-status');
    if (signInStatusEl) {
        if (signInAvailable) {
            signInStatusEl.textContent = 'Sign-in: Open';
        } else {
            // Provide specific reason why sign-in is closed
            let reason = 'Sign-in: Closed';
            if (!isInWindow) {
                if (!signInEnabled) {
                    reason = 'Sign-in: Disabled by staff';
                } else if (!signInWindow.start || !signInWindow.end) {
                    reason = 'Sign-in: Time window not set';
                } else {
                    reason = 'Sign-in: Outside time window';
                }
            } else if (!deviceAllowed) {
                reason = 'Sign-in: Device already used';
            } else if (geofenceEnabled && !locationAllowed) {
                reason = 'Sign-in: Not arrived at meeting';
            }
            signInStatusEl.textContent = reason;
        }
    }
}

function updateVolunteerCountDisplay() {
    const volunteerCountEl = document.getElementById('volunteer-count-display');
    const volunteerIndicator = document.getElementById('volunteer-status-indicator');

    if (volunteerCountEl) {
        const activeCount = activeVolunteers.length;
        const deviceId = getDeviceId();

        // Check if this device has an active volunteer
        const deviceVolunteer = activeVolunteers.find(v => v.deviceId === deviceId);

        if (deviceVolunteer) {
            // This device has an active volunteer - show 1/2 status
            volunteerCountEl.innerHTML = `
                <span style="color: #059669; font-weight: bold;">🤝 You are volunteering (1/2)</span><br>
                <span style="font-size: 0.8em; color: #6b7280;">Service: ${deviceVolunteer.serviceType}</span><br>
                <span style="font-size: 0.8em; color: #6b7280;">Sign out when finished (2/2)</span>
            `;

            // Update indicator
            if (volunteerIndicator) {
                volunteerIndicator.textContent = 'ACTIVE (1/2)';
                volunteerIndicator.style.background = '#dc2626';
            }
        } else {
            // No active volunteer from this device
            if (activeCount === 0) {
                volunteerCountEl.textContent = 'Sign in when you arrive, sign out when you leave';
            } else if (activeCount === 1) {
                volunteerCountEl.textContent = '1 volunteer currently active';
            } else {
                volunteerCountEl.textContent = `${activeCount} volunteers currently active`;
            }

            // Update indicator
            if (volunteerIndicator) {
                volunteerIndicator.textContent = 'AVAILABLE';
                volunteerIndicator.style.background = '#059669';
            }
        }
    }
}

function showOfficerModal() {
    try {
        const modal = document.getElementById('officer-modal');
        const codeInput = document.getElementById('officer-code');

        if (modal) {
            modal.style.display = 'block';
            console.log('✅ Officer modal opened');
        } else {
            console.error('❌ Officer modal not found');
            return;
        }

        if (codeInput) {
            codeInput.focus();
        } else {
            console.error('❌ Officer code input not found');
        }
    } catch (error) {
        console.error('❌ Error opening officer modal:', error);
    }
}

function verifyOfficer() {
    const code = document.getElementById('officer-code').value;
    if (code === OFFICER_CODE) {
        document.getElementById('officer-modal').style.display = 'none';
        showPage('officer-dashboard');
        document.getElementById('officer-code').value = '';
        loadOfficerSettings();
    } else if (code === ADMIN_CODE) {
        document.getElementById('officer-modal').style.display = 'none';
        showPage('admin-dashboard');
        document.getElementById('officer-code').value = '';
        loadAdminSettings();
    } else {
        showMessage('Invalid access code', 'error');
        document.getElementById('officer-code').value = '';
    }
}

function loadOfficerSettings() {
    // Update UI with current state
    if (signInWindow.start) document.getElementById('start-time').value = signInWindow.start;
    if (signInWindow.end) document.getElementById('end-time').value = signInWindow.end;

    document.getElementById('toggle-btn').textContent = signInEnabled ? 'Disable Sign-In' : 'Enable Sign-In';

    // Load location description
    loadLocationDescription();

    // Force update the UI immediately
    updateClock();
}

function loadAdminSettings() {
    // Load geofencing settings
    loadGeofenceSettings();

    // Load location description for admin
    loadLocationDescription();

    // Force update the UI immediately
    updateClock();
}

function updateSignInWindow() {
    const startTime = document.getElementById('start-time').value;
    const endTime = document.getElementById('end-time').value;

    if (!startTime || !endTime) {
        showMessage('Please set both start and end times', 'error');
        return;
    }

    if (startTime >= endTime) {
        showMessage('End time must be after start time', 'error');
        return;
    }

    // Check connection
    if (!isConnectedToServer()) {
        showMessage('Not connected to server. Please wait for connection or refresh the page.', 'error');
        return;
    }

    // Update local state
    signInWindow = { start: startTime, end: endTime };

    // Send to server
    socket.emit('update-settings', {
        startTime: startTime,
        endTime: endTime
    });

    showMessage('Sign-in window updated successfully', 'success');
    updateClock();
    updateSignInWindowDisplay();
}

function toggleSignIn() {
    const newEnabled = !signInEnabled;
    signInEnabled = newEnabled;

    // Update button text immediately
    document.getElementById('toggle-btn').textContent = signInEnabled ? 'Disable Sign-In' : 'Enable Sign-In';

    // Send to server
    if (socket && socket.connected) {
        socket.emit('update-settings', {
            enabled: newEnabled
        });
    } else {
        showMessage('Not connected to server. Please refresh the page.', 'error');
        return;
    }

    showMessage(`Sign-in ${newEnabled ? 'enabled' : 'disabled'}`, 'info');
    updateClock();
    updateSignInWindowDisplay();
}

function showMemberSignIn() {
    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('meeting-signin').classList.remove('hidden');

    // Show location help if geofencing is enabled and location might be an issue
    const locationHelp = document.getElementById('location-help');
    if (locationHelp && geofenceEnabled && (!currentLocation || !isWithinGeofence())) {
        locationHelp.style.display = 'block';
    }
}

// Helper function to determine which page is currently visible
function getCurrentVisiblePage() {
    const pages = ['main-menu', 'officer-dashboard', 'admin-dashboard', 'meeting-signin', 'volunteer-signin'];
    for (const pageId of pages) {
        const element = document.getElementById(pageId);
        if (element && !element.classList.contains('hidden') && element.style.display !== 'none') {
            return pageId;
        }
    }
    return 'main-menu'; // default
}

// Central page navigation function
function showPage(pageId) {
    // Hide all pages
    const pages = ['main-menu', 'officer-dashboard', 'admin-dashboard', 'meeting-signin', 'volunteer-signin'];
    pages.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.classList.add('hidden');
            element.style.display = 'none';
        }
    });

    // Show the requested page
    const targetPage = document.getElementById(pageId);
    if (targetPage) {
        targetPage.classList.remove('hidden');
        targetPage.style.display = 'block';
    }

    console.log(`Navigated to page: ${pageId}`);
}

function backToMainMenu() {
    showPage('main-menu');
    // Force update the status when returning to main menu
    updateClock();
}

// Helper function to check if sign-in is available
function isSignInAvailable() {
    const now = new Date();
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
        now.getMinutes().toString().padStart(2, '0');

    // Check sign-in window conditions
    const isInWindow = signInWindow.start && signInWindow.end && signInEnabled &&
        currentTime >= signInWindow.start && currentTime <= signInWindow.end;

    // Check device conditions
    const deviceAllowed = !hasDeviceSignedIn();

    // Check location conditions
    const locationAllowed = !geofenceEnabled || isWithinGeofence();

    return isInWindow && deviceAllowed && locationAllowed;
}

// Show message when disabled button is clicked
function showDisabledButtonMessage() {
    const now = new Date();
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
        now.getMinutes().toString().padStart(2, '0');

    const isInWindow = signInWindow.start && signInWindow.end && signInEnabled &&
        currentTime >= signInWindow.start && currentTime <= signInWindow.end;
    const deviceAllowed = !hasDeviceSignedIn();
    const locationAllowed = !geofenceEnabled || isWithinGeofence();

    let message = 'Sign-in is currently unavailable. ';

    if (!signInEnabled) {
        message += 'Sign-in has been disabled by staff.';
    } else if (!signInWindow.start || !signInWindow.end) {
        message += 'No sign-in time window has been set.';
    } else if (!isInWindow) {
        if (currentTime < signInWindow.start) {
            message += `Sign-in opens at ${signInWindow.start}.`;
        } else {
            message += `Sign-in closed at ${signInWindow.end}.`;
        }
    } else if (!deviceAllowed) {
        message += 'This device has already been used to sign in.';
    } else if (geofenceEnabled && !locationAllowed) {
        message += 'You must be at the meeting location to sign in.';
    }

    showMessage(message, 'error');
}

function showMeetingSignIn() {
    // Check if button should be disabled
    if (!isSignInAvailable()) {
        showDisabledButtonMessage();
        return;
    }

    showPage('meeting-signin');

    // Show location help if geofencing is enabled and location might be an issue
    const locationHelp = document.getElementById('location-help');
    if (locationHelp && geofenceEnabled && (!currentLocation || !isWithinGeofence())) {
        locationHelp.style.display = 'block';
    }
}

function showVolunteerSignIn() {
    // Check if button should be disabled
    if (!isSignInAvailable()) {
        showDisabledButtonMessage();
        return;
    }

    showPage('volunteer-signin');
}

async function submitMemberSignIn() {
    const fullName = document.getElementById('meeting-full-name').value.trim();
    const studentId = document.getElementById('meeting-student-id').value.trim();
    const gradeLevel = document.getElementById('meeting-grade-level').value;

    if (!fullName || !studentId || !gradeLevel) {
        showMessage('Please fill in all fields', 'error');
        return;
    }

    // Check if this device has already signed in
    if (hasDeviceSignedIn()) {
        showMessage('This device has already been used to sign in. Please use a different device or contact staff.', 'error');
        return;
    }

    // Check geofencing
    console.log('🔍 Geofencing Check:', {
        geofenceEnabled,
        geofenceDistance,
        hasAllowedLocation: !!allowedLocation,
        hasCurrentLocation: !!currentLocation,
        isWithinGeofence: isWithinGeofence()
    });

    if (geofenceEnabled && !isWithinGeofence()) {
        const distance = allowedLocation && currentLocation ?
            Math.round(calculateDistance(
                currentLocation.latitude,
                currentLocation.longitude,
                allowedLocation.latitude,
                allowedLocation.longitude
            )) : 'unknown';

        showMessage(`You must be within ${geofenceDistance}m of the meeting location to sign in. You are ${distance}m away.`, 'error');

        // Show location help for mobile users
        const locationHelp = document.getElementById('location-help');
        if (locationHelp) {
            locationHelp.style.display = 'block';
        }
        return;
    }

    // Check for blacklisted student ID
    if (blacklistedIds.some(item => item.studentId === studentId)) {
        showMessage('This student ID is currently restricted from signing in. Please contact staff.', 'error');
        return;
    }

    // Check for duplicate student ID
    if (members.some(member => member.studentId === studentId)) {
        showMessage('Student ID already registered', 'error');
        return;
    }

    const deviceId = getDeviceId();

    // Get current location for proximity tracking
    let memberLocation = null;
    try {
        if (navigator.geolocation) {
            memberLocation = await getCurrentLocation();
            console.log('📍 Member location captured for proximity tracking');
        }
    } catch (error) {
        console.log('⚠️ Could not capture member location for tracking:', error.message);
        // Continue with sign-in even if location capture fails
    }

    // Send to server
    if (socket && socket.connected) {
        socket.emit('meeting-signin', {
            fullName,
            studentId,
            gradeLevel: parseInt(gradeLevel),
            deviceId: deviceId,
            location: memberLocation // Include location data
        });
    } else {
        showMessage('Not connected to server. Please refresh the page to connect.', 'error');
    }

    // Reset form and return to main menu
    document.getElementById('meeting-signin-form').reset();
    setTimeout(() => {
        showPage('main-menu');
    }, 2000);
}

function viewMembers() {
    const memberList = document.getElementById('member-list');
    const container = document.getElementById('members-container');

    if (members.length === 0) {
        container.innerHTML = '<p>No members registered yet.</p>';
    } else {
        container.innerHTML = members.map(member => {
            const proximityStatus = getMemberProximityStatus(member);
            const proximityDisplay = proximityStatus.distance !== null
                ? `<span style="color: ${proximityStatus.color};">${proximityStatus.icon} ${proximityStatus.distance}m</span>`
                : `<span style="color: #64748b;">❓ No location</span>`;

            return `
                <div class="member-item">
                    <div>
                        <strong>${member.fullName}</strong><br>
                        ID: ${member.studentId} | Grade: ${member.gradeLevel}<br>
                        <small>Signed in: ${new Date(member.timestamp).toLocaleString()}</small><br>
                        <small style="color: #6c757d;">Device: ${member.deviceId || 'Legacy'}</small><br>
                        <small>Proximity: ${proximityDisplay}</small>
                    </div>
                    <button onclick="removeMember(${member.id})">Remove</button>
                </div>
            `;
        }).join('');
    }

    memberList.classList.toggle('hidden');
}

function removeMember(id) {
    if (confirm('Are you sure you want to remove this member?')) {
        if (socket && socket.connected) {
            socket.emit('remove-member', id);
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

function clearMembers() {
    if (confirm('Are you sure you want to clear all members? This cannot be undone.')) {
        if (socket && socket.connected) {
            socket.emit('clear-members');
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

// Volunteer Management Functions
function viewActiveVolunteers() {
    console.log('🧪 viewActiveVolunteers called');
    console.log('📊 Active volunteers data:', activeVolunteers);

    const volunteerList = document.getElementById('volunteer-list');
    const container = document.getElementById('volunteers-container');

    if (activeVolunteers.length === 0) {
        container.innerHTML = '<p>No volunteers currently signed in.</p>';
        console.log('📝 No active volunteers found');
    } else {
        console.log('📝 Displaying', activeVolunteers.length, 'active volunteers');
        container.innerHTML = activeVolunteers.map(volunteer => {
            const signInTime = new Date(volunteer.signInTime);
            const duration = Math.floor((Date.now() - signInTime.getTime()) / (1000 * 60)); // minutes
            const hours = Math.floor(duration / 60);
            const minutes = duration % 60;
            const durationText = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

            return `
                <div class="member-item">
                    <div>
                        <strong>${volunteer.fullName}</strong><br>
                        ID: ${volunteer.studentId} | Grade: ${volunteer.gradeLevel}<br>
                        Service: <strong>${volunteer.serviceType}</strong><br>
                        <small>Signed in: ${signInTime.toLocaleString()}</small><br>
                        <small style="color: #059669;">Duration: ${durationText}</small>
                    </div>
                    <button onclick="forceSignOutVolunteer('${volunteer.studentId}')" style="background: #dc2626;">Sign Out</button>
                </div>
            `;
        }).join('');
    }

    volunteerList.classList.toggle('hidden');
    console.log('✅ Volunteer list visibility toggled');
}

function viewVolunteerSessions() {
    const sessionsList = document.getElementById('volunteer-sessions-list');
    const container = document.getElementById('volunteer-sessions-container');

    if (volunteerSessions.length === 0) {
        container.innerHTML = '<p>No completed volunteer sessions yet.</p>';
    } else {
        container.innerHTML = volunteerSessions.map(session => {
            const signInTime = new Date(session.signInTime);
            const signOutTime = new Date(session.signOutTime);
            const hours = Math.floor(session.durationMinutes / 60);
            const minutes = session.durationMinutes % 60;
            const durationText = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

            return `
                <div class="member-item">
                    <div>
                        <strong>${session.fullName}</strong><br>
                        ID: ${session.studentId} | Grade: ${session.gradeLevel}<br>
                        Service: <strong>${session.serviceType}</strong><br>
                        <small>In: ${signInTime.toLocaleString()}</small><br>
                        <small>Out: ${signOutTime.toLocaleString()}</small><br>
                        <small style="color: #059669;">Duration: ${durationText}</small>
                        ${session.summary ? `<br><small>Summary: ${session.summary}</small>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    sessionsList.classList.toggle('hidden');
}

function forceSignOutVolunteer(studentId) {
    if (confirm('Force sign out this volunteer?')) {
        if (socket && socket.connected) {
            socket.emit('volunteer-signout', {
                studentId: studentId,
                summary: 'Signed out by staff'
            });
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

function exportVolunteerData() {
    if (volunteerSessions.length === 0 && activeVolunteers.length === 0) {
        showMessage('No volunteer data to export', 'error');
        return;
    }

    // Create CSV content for completed sessions
    let csvContent = 'Name,Student ID,Grade,Service Type,Sign In Time,Sign Out Time,Duration (minutes),Summary\n';

    // Add completed sessions
    volunteerSessions.forEach(session => {
        const signInTime = new Date(session.signInTime).toLocaleString();
        const signOutTime = new Date(session.signOutTime).toLocaleString();
        const summary = (session.summary || '').replace(/,/g, ';'); // Replace commas to avoid CSV issues

        csvContent += `"${session.fullName}","${session.studentId}",${session.gradeLevel},"${session.serviceType}","${signInTime}","${signOutTime}",${session.durationMinutes},"${summary}"\n`;
    });

    // Add currently active volunteers (ongoing sessions)
    activeVolunteers.forEach(volunteer => {
        const signInTime = new Date(volunteer.signInTime).toLocaleString();
        const duration = Math.floor((Date.now() - new Date(volunteer.signInTime).getTime()) / (1000 * 60));

        csvContent += `"${volunteer.fullName}","${volunteer.studentId}",${volunteer.gradeLevel},"${volunteer.serviceType}","${signInTime}","ACTIVE",${duration},"Currently active"\n`;
    });

    // Create and download file
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `volunteer-data-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);

    showMessage('Volunteer data exported successfully!', 'success');
}

function clearVolunteerData() {
    if (confirm('Are you sure you want to clear ALL volunteer data? This will remove:\n\n• All active volunteers (they will be signed out)\n• All completed volunteer sessions\n\nThis action cannot be undone.')) {
        if (socket && socket.connected) {
            socket.emit('clear-volunteer-data');
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

function resetDeviceSignIns() {
    if (confirm('Are you sure you want to reset all device sign-ins? This will allow all devices to sign in again.')) {
        if (socket && socket.connected) {
            socket.emit('reset-devices');
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

async function setMeetingLocation() {
    try {
        showMessage('Getting current location...', 'info');
        const location = await getCurrentLocation();
        allowedLocation = location;

        // Send to server
        if (socket && socket.connected) {
            socket.emit('update-geofencing', {
                enabled: geofenceEnabled,
                location: allowedLocation
            });
        }

        document.getElementById('current-location-display').textContent =
            `Meeting location set: ${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`;

        showMessage('Meeting location set successfully!', 'success');
        updateLocationStatus();
    } catch (error) {
        showMessage('Unable to get location. Please enable location services.', 'error');
    }
}

function toggleGeofencing() {
    if (!allowedLocation) {
        showMessage('Please set meeting location first', 'error');
        return;
    }

    geofenceEnabled = !geofenceEnabled;
    // Send to server
    if (socket && socket.connected) {
        socket.emit('update-geofencing', {
            enabled: geofenceEnabled,
            location: allowedLocation
        });
    }

    document.getElementById('geofence-btn').textContent =
        geofenceEnabled ? '🔓 Disable Geofencing' : '🔒 Enable Geofencing';

    document.getElementById('geofence-status').textContent =
        `Geofencing: ${geofenceEnabled ? 'Enabled' : 'Disabled'}`;

    showMessage(`Geofencing ${geofenceEnabled ? 'enabled' : 'disabled'}`, 'info');
    updateLocationStatus();
}

function loadGeofenceSettings() {
    // Update UI with current server state
    if (allowedLocation) {
        document.getElementById('current-location-display').textContent =
            `Meeting location: ${allowedLocation.latitude.toFixed(6)}, ${allowedLocation.longitude.toFixed(6)}`;
    }

    document.getElementById('geofence-btn').textContent =
        geofenceEnabled ? '🔓 Disable Geofencing' : '🔒 Enable Geofencing';
    document.getElementById('geofence-status').textContent =
        `Geofencing: ${geofenceEnabled ? 'Enabled' : 'Disabled'}`;
}

function exportSpreadsheet() {
    if (members.length === 0) {
        showMessage('No members to export', 'error');
        return;
    }

    // Sort members by grade level (9th to 12th), then alphabetically by name
    const sortedMembers = [...members].sort((a, b) => {
        if (a.gradeLevel !== b.gradeLevel) {
            return a.gradeLevel - b.gradeLevel;
        }
        return a.fullName.localeCompare(b.fullName);
    });

    // Group by grade level
    const gradeGroups = {
        9: [],
        10: [],
        11: [],
        12: []
    };

    sortedMembers.forEach(member => {
        gradeGroups[member.gradeLevel].push(member);
    });

    // Create CSV content with 4 columns: Name, ID, Grade, Time
    let csvContent = 'Name,ID,Grade,Time\n';

    // Process grades from 9th to 12th (ascending order)
    [9, 10, 11, 12].forEach(grade => {
        if (gradeGroups[grade].length > 0) {
            // Add section header
            csvContent += `\n--- ${grade}th Grade ---,,,\n`;

            // Add each member in this grade (already sorted alphabetically)
            gradeGroups[grade].forEach(member => {
                const date = new Date(member.timestamp);
                const timeOnly = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                csvContent += `${member.fullName},${member.studentId},${grade},"${timeOnly}"\n`;
            });
        }
    });

    // Create and download file
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CHOC_Members_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    showMessage('Spreadsheet exported successfully', 'success');
}

function updateUI() {
    // Update member button state based on sign-in window
    updateClock();
}

function showMessage(text, type) {
    const messageEl = document.getElementById('message');
    messageEl.textContent = text;
    messageEl.className = `message ${type}`;
    messageEl.classList.remove('hidden');

    setTimeout(() => {
        messageEl.classList.add('hidden');
    }, 4000);
}

// Allow Enter key to submit officer code
document.addEventListener('keypress', function (e) {
    if (e.key === 'Enter' && document.getElementById('officer-modal').style.display === 'block') {
        verifyOfficer();
    }
});

// Geofence distance control functions
function updateGeofenceDistance() {
    const slider = document.getElementById('distance-slider');
    const valueDisplay = document.getElementById('distance-value');

    if (slider && valueDisplay) {
        geofenceDistance = parseInt(slider.value);
        valueDisplay.textContent = geofenceDistance;

        // Save to localStorage
        localStorage.setItem('choc-geofence-distance', geofenceDistance);

        // Update location status immediately
        updateLocationStatus();

        // Sync with server if connected
        if (socket && socket.connected) {
            socket.emit('update-geofence-distance', { distance: geofenceDistance });
        }

        console.log('Geofence distance updated to:', geofenceDistance + 'm');
    }
}

function loadGeofenceDistance() {
    const saved = localStorage.getItem('choc-geofence-distance');
    if (saved) {
        geofenceDistance = parseInt(saved);
        const slider = document.getElementById('distance-slider');
        const valueDisplay = document.getElementById('distance-value');

        if (slider) slider.value = geofenceDistance;
        if (valueDisplay) valueDisplay.textContent = geofenceDistance;
    }
}
// Location Description Functions
function updateLocationDescription() {
    const description = document.getElementById('location-description').value.trim();

    // Check connection first
    if (!isConnectedToServer()) {
        showMessage('Not connected to server. Please wait for connection or refresh the page.', 'error');
        console.log('Connection status:', socket ? socket.connected : 'Socket not initialized');
        return;
    }

    // Update local state
    locationDescription = description;

    // Send to server
    socket.emit('update-location-description', { description: description });

    // Update displays
    updateLocationDescriptionDisplay();
    updateOfficerDescriptionDisplay();

    showMessage('Meeting location description updated successfully', 'success');
}

function updateLocationDescriptionDisplay() {
    const locationInfoEl = document.getElementById('meeting-location-info');
    const locationTextEl = document.getElementById('meeting-location-text');

    if (locationDescription && locationDescription.trim()) {
        if (locationTextEl) {
            locationTextEl.textContent = `📍 Meeting Location: ${locationDescription}`;
        }
        if (locationInfoEl) {
            locationInfoEl.style.display = 'block';
        }
    } else {
        if (locationInfoEl) {
            locationInfoEl.style.display = 'none';
        }
    }
}

function updateOfficerDescriptionDisplay() {
    const currentDescriptionEl = document.getElementById('current-description-display');
    if (currentDescriptionEl) {
        if (locationDescription && locationDescription.trim()) {
            currentDescriptionEl.textContent = `Current description: ${locationDescription}`;
        } else {
            currentDescriptionEl.textContent = 'Current description: Not set';
        }
    }
}

function loadLocationDescription() {
    // Update textarea with current description
    const textarea = document.getElementById('location-description');
    if (textarea) {
        textarea.value = locationDescription || '';
    }

    // Update displays
    updateOfficerDescriptionDisplay();
    updateLocationDescriptionDisplay();
}
// Connection Status Functions
function updateConnectionStatus(connected) {
    const syncIndicator = document.getElementById('sync-indicator');
    if (syncIndicator) {
        if (connected) {
            syncIndicator.textContent = '🔄 Connected';
            syncIndicator.style.color = '#10b981';
            syncIndicator.style.display = 'inline';
        } else {
            syncIndicator.textContent = '❌ Disconnected';
            syncIndicator.style.color = '#dc2626';
            syncIndicator.style.display = 'inline';
        }
    }
}

function isConnectedToServer() {
    return socket && socket.connected;
}
// Help Modal Functions
function showHelpModal() {
    document.getElementById('help-modal').style.display = 'block';
}

function closeHelpModal() {
    document.getElementById('help-modal').style.display = 'none';
}

// Close help modal when clicking outside
window.addEventListener('click', function (event) {
    const helpModal = document.getElementById('help-modal');
    if (event.target === helpModal) {
        closeHelpModal();
    }
});

// Close help modal with Escape key
document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
        const helpModal = document.getElementById('help-modal');
        if (helpModal.style.display === 'block') {
            closeHelpModal();
        }
    }
});
// Proximity Monitoring Functions
function viewProximityData() {
    if (!allowedLocation) {
        showMessage('No meeting location set. Please set meeting location first.', 'error');
        return;
    }

    if (members.length === 0) {
        showMessage('No members have signed in yet.', 'info');
        return;
    }

    const proximityInfo = document.getElementById('proximity-info');
    let html = '<h4 style="margin-bottom: 15px; color: #1e40af;">📍 Member Proximity Report</h4>';

    // Show meeting location reference
    html += `
        <div style="margin-bottom: 20px; padding: 12px; background: linear-gradient(135deg, #e0f2fe, #f0f9ff); border-radius: 10px; border: 2px solid #0ea5e9;">
            <div style="font-weight: 600; color: #0c4a6e; margin-bottom: 8px;">
                🏠 Meeting Location (Reference Point):
            </div>
            <div style="font-family: 'Courier New', monospace; font-size: 0.9em; color: #0c4a6e; line-height: 1.4;">
                Lat: ${allowedLocation.latitude.toFixed(6)}<br>
                Lng: ${allowedLocation.longitude.toFixed(6)}
            </div>
            <div style="margin-top: 8px;">
                <button onclick="openMeetingLocationInMaps()" 
                        style="padding: 6px 12px; font-size: 0.8em; background: #0ea5e9; color: white; border: none; border-radius: 6px; cursor: pointer;">
                    🗺️ View Meeting Location on Maps
                </button>
            </div>
        </div>
    `;

    // Filter members with location data
    const membersWithLocation = members.filter(member => member.location);
    const membersWithoutLocation = members.filter(member => !member.location);

    if (membersWithLocation.length === 0) {
        html += '<div style="padding: 15px; background: #fff3cd; border-radius: 8px; border: 1px solid #ffeaa7; margin-bottom: 15px;">';
        html += '<strong>⚠️ No Location Data Available</strong><br>';
        html += 'None of the signed-in members have location data. This could be because:<br>';
        html += '• Location services were disabled<br>';
        html += '• Members signed in before location tracking was implemented<br>';
        html += '• Browser blocked location access';
        html += '</div>';
    } else {
        // Sort by distance (closest first)
        const sortedMembers = membersWithLocation.map(member => {
            const distance = calculateDistance(
                member.location.latitude,
                member.location.longitude,
                allowedLocation.latitude,
                allowedLocation.longitude
            );
            return { ...member, distance: Math.round(distance) };
        }).sort((a, b) => a.distance - b.distance);

        html += '<div style="max-height: 300px; overflow-y: auto;">';

        sortedMembers.forEach(member => {
            let statusColor = '#059669'; // Green for close
            let statusIcon = '✅';
            let statusText = 'At location';

            if (member.distance > geofenceDistance) {
                statusColor = '#dc2626'; // Red for far
                statusIcon = '❌';
                statusText = 'Outside range';
            } else if (member.distance > geofenceDistance * 0.7) {
                statusColor = '#d97706'; // Orange for borderline
                statusIcon = '⚠️';
                statusText = 'Near edge';
            }

            html += `
                <div style="padding: 15px; margin: 10px 0; background: white; border-radius: 12px; border-left: 4px solid ${statusColor}; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                        <div style="flex-grow: 1;">
                            <strong style="color: #1e40af; font-size: 1.1em;">${member.fullName}</strong>
                            <div style="font-size: 0.9em; color: #64748b; margin: 4px 0;">
                                ID: ${member.studentId} • Grade: ${member.gradeLevel}
                            </div>
                            <div style="font-size: 0.85em; color: #64748b; margin: 4px 0;">
                                Signed in: ${new Date(member.timestamp).toLocaleTimeString()} on ${new Date(member.timestamp).toLocaleDateString()}
                            </div>
                            <div style="margin-top: 8px; padding: 8px; background: #f8fafc; border-radius: 6px; border: 1px solid #e2e8f0;">
                                <div style="font-size: 0.85em; color: #374151; font-weight: 600; margin-bottom: 4px;">
                                    📍 Sign-in Location:
                                </div>
                                <div style="font-family: 'Courier New', monospace; font-size: 0.8em; color: #1e40af; line-height: 1.4;">
                                    Lat: ${member.location.latitude.toFixed(6)}<br>
                                    Lng: ${member.location.longitude.toFixed(6)}
                                </div>
                                <div style="font-size: 0.75em; color: #64748b; margin-top: 4px;">
                                    Accuracy: ±${Math.round(member.location.accuracy || 0)}m
                                </div>
                                <button onclick="openLocationInMaps(${member.location.latitude}, ${member.location.longitude}, '${member.fullName}')" 
                                        style="margin-top: 6px; padding: 4px 8px; font-size: 0.75em; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer;">
                                    🗺️ View on Maps
                                </button>
                            </div>
                        </div>
                        <div style="text-align: right; margin-left: 15px;">
                            <div style="font-size: 1.2em; font-weight: bold; color: ${statusColor};">
                                ${statusIcon} ${member.distance}m
                            </div>
                            <div style="font-size: 0.8em; color: ${statusColor}; font-weight: 600;">
                                ${statusText}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });

        html += '</div>';

        // Summary statistics
        const avgDistance = Math.round(sortedMembers.reduce((sum, m) => sum + m.distance, 0) / sortedMembers.length);
        const withinRange = sortedMembers.filter(m => m.distance <= geofenceDistance).length;
        const outsideRange = sortedMembers.filter(m => m.distance > geofenceDistance).length;

        html += `
            <div style="margin-top: 15px; padding: 12px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0;">
                <strong style="color: #1e40af;">📊 Summary Statistics</strong><br>
                <div style="margin-top: 8px; font-size: 0.9em;">
                    • Average distance: <strong>${avgDistance}m</strong><br>
                    • Within range (≤${geofenceDistance}m): <strong style="color: #059669;">${withinRange} members</strong><br>
                    • Outside range (>${geofenceDistance}m): <strong style="color: #dc2626;">${outsideRange} members</strong><br>
                    • No location data: <strong style="color: #64748b;">${membersWithoutLocation.length} members</strong>
                </div>
            </div>
        `;
    }

    if (membersWithoutLocation.length > 0) {
        html += `
            <div style="margin-top: 15px; padding: 12px; background: #f1f5f9; border-radius: 8px; border: 1px solid #cbd5e1;">
                <strong style="color: #64748b;">📱 Members without location data:</strong><br>
                <div style="margin-top: 8px; font-size: 0.9em; color: #64748b;">
        `;

        membersWithoutLocation.forEach(member => {
            html += `• ${member.fullName} (ID: ${member.studentId})<br>`;
        });

        html += '</div></div>';
    }

    proximityInfo.innerHTML = html;
}

function refreshProximityData() {
    if (!allowedLocation) {
        showMessage('No meeting location set. Cannot refresh proximity data.', 'error');
        return;
    }

    showMessage('Proximity data refreshed', 'success');
    viewProximityData();
}

// Helper function to get proximity status for a member
function getMemberProximityStatus(member) {
    if (!member.location || !allowedLocation) {
        return { status: 'unknown', distance: null, color: '#64748b', icon: '❓' };
    }

    const distance = Math.round(calculateDistance(
        member.location.latitude,
        member.location.longitude,
        allowedLocation.latitude,
        allowedLocation.longitude
    ));

    if (distance <= geofenceDistance) {
        return { status: 'within', distance, color: '#059669', icon: '✅' };
    } else if (distance <= geofenceDistance * 1.5) {
        return { status: 'near', distance, color: '#d97706', icon: '⚠️' };
    } else {
        return { status: 'far', distance, color: '#dc2626', icon: '❌' };
    }
}
// Map Integration Functions
function openLocationInMaps(lat, lng, memberName) {
    const url = `https://www.google.com/maps?q=${lat},${lng}&z=18&t=h`;
    window.open(url, '_blank');
    console.log(`📍 Opened map for ${memberName} at coordinates: ${lat}, ${lng}`);
}

function openMeetingLocationInMaps() {
    if (!allowedLocation) {
        showMessage('No meeting location set', 'error');
        return;
    }

    const url = `https://www.google.com/maps?q=${allowedLocation.latitude},${allowedLocation.longitude}&z=18&t=h`;
    window.open(url, '_blank');
    console.log(`📍 Opened meeting location map at: ${allowedLocation.latitude}, ${allowedLocation.longitude}`);
}
// Proximity Monitoring - Clear Data Function
function clearProximityData() {
    if (confirm('Are you sure you want to clear all location data? This will remove GPS coordinates from all members but keep their sign-in records.')) {
        if (socket && socket.connected) {
            socket.emit('clear-location-data');
            showMessage('Location data cleared successfully', 'success');

            // Clear local proximity display
            const proximityInfo = document.getElementById('proximity-info');
            if (proximityInfo) {
                proximityInfo.innerHTML = 'Location data has been cleared. Click "View Member Locations" to see current data.';
            }
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

// System Configuration Functions
function updateOfficerPassword() {
    const newPassword = document.getElementById('new-officer-password').value.trim();
    if (!newPassword) {
        showMessage('Please enter a new password', 'error');
        return;
    }

    if (newPassword.length < 6) {
        showMessage('Password must be at least 6 characters long', 'error');
        return;
    }

    if (socket && socket.connected) {
        socket.emit('update-officer-password', { password: newPassword });
        document.getElementById('new-officer-password').value = '';
        showMessage('Officer password updated successfully', 'success');
    } else {
        showMessage('Not connected to server. Please refresh the page.', 'error');
    }
}

function updateAdminPassword() {
    const newPassword = document.getElementById('new-admin-password').value.trim();
    if (!newPassword) {
        showMessage('Please enter a new password', 'error');
        return;
    }

    if (newPassword.length < 6) {
        showMessage('Password must be at least 6 characters long', 'error');
        return;
    }

    if (socket && socket.connected) {
        socket.emit('update-admin-password', { password: newPassword });
        document.getElementById('new-admin-password').value = '';
        showMessage('Admin password updated successfully', 'success');
    } else {
        showMessage('Not connected to server. Please refresh the page.', 'error');
    }
}

function backupData() {
    if (socket && socket.connected) {
        socket.emit('backup-data');
    } else {
        showMessage('Not connected to server. Please refresh the page.', 'error');
    }
}

function restoreData() {
    document.getElementById('restore-file').click();
}

function handleRestoreFile(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = JSON.parse(e.target.result);
            if (socket && socket.connected) {
                socket.emit('restore-data', data);
            } else {
                showMessage('Not connected to server. Please refresh the page.', 'error');
            }
        } catch (error) {
            showMessage('Invalid backup file format', 'error');
        }
    };
    reader.readAsText(file);
}

function updateSessionTimeout() {
    const timeout = parseInt(document.getElementById('session-timeout').value);
    if (timeout < 5 || timeout > 480) {
        showMessage('Session timeout must be between 5 and 480 minutes', 'error');
        return;
    }

    systemSettings.sessionTimeout = timeout;
    localStorage.setItem('choc-session-timeout', timeout);

    if (socket && socket.connected) {
        socket.emit('update-system-settings', { sessionTimeout: timeout });
    }

    showMessage('Session timeout updated successfully', 'success');
}

function updateSecurityPolicy() {
    const policy = document.getElementById('security-policy').value;
    systemSettings.securityPolicy = policy;
    localStorage.setItem('choc-security-policy', policy);

    if (socket && socket.connected) {
        socket.emit('update-system-settings', { securityPolicy: policy });
    }

    showMessage('Security policy updated successfully', 'success');
}

// Advanced Member Management Functions
function viewMemberProfiles() {
    const profilesDiv = document.getElementById('member-profiles');
    const attendanceDiv = document.getElementById('attendance-history');
    const blacklistDiv = document.getElementById('blacklist-management');

    // Hide other sections
    attendanceDiv.classList.add('hidden');
    blacklistDiv.classList.add('hidden');

    // Toggle profiles section
    profilesDiv.classList.toggle('hidden');

    if (!profilesDiv.classList.contains('hidden')) {
        loadMemberProfiles();
    }
}

function loadMemberProfiles() {
    const container = document.getElementById('profiles-container');

    if (members.length === 0) {
        container.innerHTML = '<p>No members registered yet.</p>';
        return;
    }

    let html = '<div style="max-height: 400px; overflow-y: auto;">';

    members.forEach(member => {
        const profile = memberProfiles[member.studentId] || {};
        const signInTime = new Date(member.timestamp).toLocaleString();

        html += `
            <div style="padding: 15px; margin: 10px 0; background: white; border-radius: 8px; border: 1px solid #e2e8f0;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                    <div style="flex-grow: 1;">
                        <strong style="color: #1e40af; font-size: 1.1em;">${member.fullName}</strong>
                        <div style="font-size: 0.9em; color: #64748b; margin: 4px 0;">
                            ID: ${member.studentId} • Grade: ${member.gradeLevel}
                        </div>
                        <div style="font-size: 0.85em; color: #64748b;">
                            Last Sign-in: ${signInTime}
                        </div>
                        <div style="margin-top: 8px;">
                            <div style="font-size: 0.9em; margin: 2px 0;">
                                <strong>Emergency Contact:</strong> ${profile.emergencyContact || 'Not set'}
                            </div>
                            <div style="font-size: 0.9em; margin: 2px 0;">
                                <strong>Medical Info:</strong> ${profile.medicalInfo || 'None'}
                            </div>
                            <div style="font-size: 0.9em; margin: 2px 0;">
                                <strong>Notes:</strong> ${profile.notes || 'None'}
                            </div>
                        </div>
                    </div>
                    <button onclick="editMemberProfile('${member.studentId}')" 
                            style="padding: 6px 12px; background: #3b82f6; color: white; border: none; border-radius: 4px; cursor: pointer;">
                        Edit Profile
                    </button>
                </div>
            </div>
        `;
    });

    html += '</div>';
    container.innerHTML = html;
}

function editMemberProfile(studentId) {
    const member = members.find(m => m.studentId === studentId);
    const profile = memberProfiles[studentId] || {};

    const emergencyContact = prompt('Emergency Contact:', profile.emergencyContact || '');
    if (emergencyContact === null) return;

    const medicalInfo = prompt('Medical Information:', profile.medicalInfo || '');
    if (medicalInfo === null) return;

    const notes = prompt('Additional Notes:', profile.notes || '');
    if (notes === null) return;

    memberProfiles[studentId] = {
        emergencyContact: emergencyContact.trim(),
        medicalInfo: medicalInfo.trim(),
        notes: notes.trim()
    };

    // Save to server
    if (socket && socket.connected) {
        socket.emit('update-member-profile', {
            studentId: studentId,
            profile: memberProfiles[studentId]
        });
    }

    showMessage('Member profile updated successfully', 'success');
    loadMemberProfiles();
}

function viewAttendanceHistory() {
    const profilesDiv = document.getElementById('member-profiles');
    const attendanceDiv = document.getElementById('attendance-history');
    const blacklistDiv = document.getElementById('blacklist-management');

    // Hide other sections
    profilesDiv.classList.add('hidden');
    blacklistDiv.classList.add('hidden');

    // Toggle attendance section
    attendanceDiv.classList.toggle('hidden');

    if (!attendanceDiv.classList.contains('hidden')) {
        loadAttendanceHistory();
    }
}

function loadAttendanceHistory() {
    const container = document.getElementById('history-container');

    if (members.length === 0) {
        container.innerHTML = '<p>No attendance records available.</p>';
        return;
    }

    // Group members by student ID and count attendance
    const attendanceMap = {};

    members.forEach(member => {
        if (!attendanceMap[member.studentId]) {
            attendanceMap[member.studentId] = {
                name: member.fullName,
                grade: member.gradeLevel,
                count: 0,
                dates: []
            };
        }
        attendanceMap[member.studentId].count++;
        attendanceMap[member.studentId].dates.push(new Date(member.timestamp).toLocaleDateString());
    });

    let html = '<div style="max-height: 400px; overflow-y: auto;">';

    Object.entries(attendanceMap).forEach(([studentId, data]) => {
        html += `
            <div style="padding: 12px; margin: 8px 0; background: white; border-radius: 6px; border: 1px solid #e2e8f0;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <strong>${data.name}</strong> (ID: ${studentId})
                        <div style="font-size: 0.9em; color: #64748b;">
                            Grade: ${data.grade} • Total Meetings: ${data.count}
                        </div>
                    </div>
                    <div style="text-align: right; font-size: 0.9em; color: #059669;">
                        ${data.count} meetings attended
                    </div>
                </div>
            </div>
        `;
    });

    html += '</div>';
    container.innerHTML = html;
}

function searchAttendanceHistory() {
    const searchTerm = document.getElementById('search-member').value.trim().toLowerCase();
    if (!searchTerm) {
        loadAttendanceHistory();
        return;
    }

    const container = document.getElementById('history-container');
    const filteredMembers = members.filter(member =>
        member.fullName.toLowerCase().includes(searchTerm) ||
        member.studentId.toLowerCase().includes(searchTerm)
    );

    if (filteredMembers.length === 0) {
        container.innerHTML = '<p>No matching records found.</p>';
        return;
    }

    let html = '<div style="max-height: 400px; overflow-y: auto;">';

    filteredMembers.forEach(member => {
        const signInTime = new Date(member.timestamp).toLocaleString();
        html += `
            <div style="padding: 12px; margin: 8px 0; background: white; border-radius: 6px; border: 1px solid #e2e8f0;">
                <strong>${member.fullName}</strong> (ID: ${member.studentId})
                <div style="font-size: 0.9em; color: #64748b;">
                    Grade: ${member.gradeLevel} • Signed in: ${signInTime}
                </div>
            </div>
        `;
    });

    html += '</div>';
    container.innerHTML = html;
}

function manageBlacklist() {
    const profilesDiv = document.getElementById('member-profiles');
    const attendanceDiv = document.getElementById('attendance-history');
    const blacklistDiv = document.getElementById('blacklist-management');

    // Hide other sections
    profilesDiv.classList.add('hidden');
    attendanceDiv.classList.add('hidden');

    // Toggle blacklist section
    blacklistDiv.classList.toggle('hidden');

    if (!blacklistDiv.classList.contains('hidden')) {
        loadBlacklist();
    }
}

function loadBlacklist() {
    const container = document.getElementById('blacklist-container');

    if (blacklistedIds.length === 0) {
        container.innerHTML = '<p>No blacklisted student IDs.</p>';
        return;
    }

    let html = '<div style="max-height: 300px; overflow-y: auto;">';

    blacklistedIds.forEach(item => {
        html += `
            <div style="padding: 10px; margin: 5px 0; background: #fee2e2; border-radius: 6px; border: 1px solid #fecaca;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <strong>Student ID: ${item.studentId}</strong>
                        <div style="font-size: 0.9em; color: #dc2626;">
                            Reason: ${item.reason}
                        </div>
                        <div style="font-size: 0.8em; color: #64748b;">
                            Added: ${new Date(item.timestamp).toLocaleString()}
                        </div>
                    </div>
                    <button onclick="removeFromBlacklist('${item.studentId}')" 
                            style="padding: 4px 8px; background: #dc2626; color: white; border: none; border-radius: 4px; cursor: pointer;">
                        Remove
                    </button>
                </div>
            </div>
        `;
    });

    html += '</div>';
    container.innerHTML = html;
}

function addToBlacklist() {
    const studentId = document.getElementById('blacklist-student-id').value.trim();
    const reason = document.getElementById('blacklist-reason').value.trim();

    if (!studentId) {
        showMessage('Please enter a student ID', 'error');
        return;
    }

    if (!reason) {
        showMessage('Please enter a reason for blacklisting', 'error');
        return;
    }

    // Check if already blacklisted
    if (blacklistedIds.some(item => item.studentId === studentId)) {
        showMessage('Student ID is already blacklisted', 'error');
        return;
    }

    const blacklistItem = {
        studentId: studentId,
        reason: reason,
        timestamp: new Date().toISOString()
    };

    blacklistedIds.push(blacklistItem);

    // Save to server
    if (socket && socket.connected) {
        socket.emit('update-blacklist', { action: 'add', item: blacklistItem });
    }

    // Clear form
    document.getElementById('blacklist-student-id').value = '';
    document.getElementById('blacklist-reason').value = '';

    showMessage('Student ID added to blacklist', 'success');
    loadBlacklist();
}

function removeFromBlacklist(studentId) {
    if (confirm(`Are you sure you want to remove ${studentId} from the blacklist?`)) {
        blacklistedIds = blacklistedIds.filter(item => item.studentId !== studentId);

        // Save to server
        if (socket && socket.connected) {
            socket.emit('update-blacklist', { action: 'remove', studentId: studentId });
        }

        showMessage('Student ID removed from blacklist', 'success');
        loadBlacklist();
    }
}

// Load system settings on admin dashboard load
function loadAdminSettings() {
    // Load geofencing settings
    loadGeofenceSettings();

    // Load location description for admin
    loadLocationDescription();

    // Load system settings
    const savedTimeout = localStorage.getItem('choc-session-timeout');
    const savedPolicy = localStorage.getItem('choc-security-policy');

    if (savedTimeout) {
        systemSettings.sessionTimeout = parseInt(savedTimeout);
        const timeoutInput = document.getElementById('session-timeout');
        if (timeoutInput) timeoutInput.value = systemSettings.sessionTimeout;
    }

    if (savedPolicy) {
        systemSettings.securityPolicy = savedPolicy;
        const policySelect = document.getElementById('security-policy');
        if (policySelect) policySelect.value = systemSettings.securityPolicy;
    }

    // Force update the UI immediately
    updateClock();
}
// Alert System Functions
function createAlert(type, severity, title, message, data = {}) {
    const alert = {
        id: Date.now() + Math.random(),
        type: type, // 'suspicious', 'geofence', 'device', 'system'
        severity: severity, // 'low', 'medium', 'high', 'critical'
        title: title,
        message: message,
        timestamp: new Date().toISOString(),
        acknowledged: false,
        data: data
    };

    activeAlerts.push(alert);
    alertHistory.push(alert);

    // Update alert counter
    updateAlertCounter();

    // Show notification
    showAlertNotification(alert);

    // Send to server
    if (socket && socket.connected) {
        socket.emit('new-alert', alert);
    }

    console.log(`🚨 Alert created: ${type} - ${title}`);
    return alert;
}

function showAlertNotification(alert) {
    const severityColors = {
        low: '#059669',
        medium: '#d97706',
        high: '#dc2626',
        critical: '#7c2d12'
    };

    const severityIcons = {
        low: '💡',
        medium: '⚠️',
        high: '🚨',
        critical: '🔥'
    };

    const icon = severityIcons[alert.severity] || '🔔';
    const color = severityColors[alert.severity] || '#6b7280';

    // Create floating alert notification
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: white;
        border-left: 4px solid ${color};
        border-radius: 8px;
        padding: 15px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        max-width: 350px;
        z-index: 10000;
        animation: slideIn 0.3s ease-out;
    `;

    notification.innerHTML = `
        <div style="display: flex; align-items: flex-start; justify-content: space-between;">
            <div style="flex-grow: 1;">
                <div style="font-weight: bold; color: ${color}; margin-bottom: 4px;">
                    ${icon} ${alert.title}
                </div>
                <div style="font-size: 0.9em; color: #374151; line-height: 1.4;">
                    ${alert.message}
                </div>
                <div style="font-size: 0.8em; color: #6b7280; margin-top: 4px;">
                    ${new Date(alert.timestamp).toLocaleTimeString()}
                </div>
            </div>
            <button onclick="this.parentElement.parentElement.remove()" 
                    style="background: none; border: none; font-size: 18px; color: #6b7280; cursor: pointer; margin-left: 10px;">
                ×
            </button>
        </div>
    `;

    document.body.appendChild(notification);

    // Auto-remove after 10 seconds
    setTimeout(() => {
        if (notification.parentElement) {
            notification.remove();
        }
    }, 10000);
}

function updateAlertCounter() {
    const counter = document.getElementById('alert-counter');
    if (counter) {
        const activeCount = activeAlerts.filter(alert => !alert.acknowledged).length;
        counter.textContent = `${activeCount} Active`;

        if (activeCount === 0) {
            counter.style.background = '#059669';
        } else if (activeCount < 3) {
            counter.style.background = '#d97706';
        } else {
            counter.style.background = '#dc2626';
        }
    }
}

function updateAlertSettings() {
    alertSettings.suspiciousActivity = document.getElementById('enable-suspicious-alerts').checked;
    alertSettings.geofenceViolations = document.getElementById('enable-geofence-alerts').checked;
    alertSettings.deviceAnomalies = document.getElementById('enable-device-alerts').checked;
    alertSettings.systemHealth = document.getElementById('enable-system-alerts').checked;

    // Save to localStorage
    localStorage.setItem('choc-alert-settings', JSON.stringify(alertSettings));

    // Send to server
    if (socket && socket.connected) {
        socket.emit('update-alert-settings', alertSettings);
    }

    showMessage('Alert settings updated successfully', 'success');
}

function viewActiveAlerts() {
    const container = document.getElementById('alerts-container');
    container.classList.toggle('hidden');

    if (!container.classList.contains('hidden')) {
        loadAlertHistory();
    }
}

function loadAlertHistory() {
    const container = document.getElementById('alerts-list');

    if (alertHistory.length === 0) {
        container.innerHTML = '<p>No alerts in history.</p>';
        return;
    }

    // Sort by timestamp (newest first)
    const sortedAlerts = [...alertHistory].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    let html = '';

    sortedAlerts.forEach(alert => {
        const severityColors = {
            low: '#059669',
            medium: '#d97706',
            high: '#dc2626',
            critical: '#7c2d12'
        };

        const severityIcons = {
            low: '💡',
            medium: '⚠️',
            high: '🚨',
            critical: '🔥'
        };

        const color = severityColors[alert.severity] || '#6b7280';
        const icon = severityIcons[alert.severity] || '🔔';
        const isActive = !alert.acknowledged;

        html += `
            <div style="padding: 12px; margin: 8px 0; background: ${isActive ? '#fef2f2' : 'white'}; border-radius: 6px; border-left: 4px solid ${color};">
                <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                    <div style="flex-grow: 1;">
                        <div style="font-weight: bold; color: ${color}; margin-bottom: 4px;">
                            ${icon} ${alert.title}
                        </div>
                        <div style="font-size: 0.9em; color: #374151; margin-bottom: 4px;">
                            ${alert.message}
                        </div>
                        <div style="font-size: 0.8em; color: #6b7280;">
                            ${new Date(alert.timestamp).toLocaleString()} • Type: ${alert.type} • Severity: ${alert.severity}
                        </div>
                    </div>
                    <div style="margin-left: 15px;">
                        ${isActive ?
                `<button onclick="acknowledgeAlert('${alert.id}')" 
                                     style="padding: 4px 8px; background: #059669; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.8em;">
                                Acknowledge
                             </button>` :
                `<span style="color: #059669; font-size: 0.8em;">✓ Acknowledged</span>`
            }
                    </div>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
}

function acknowledgeAlert(alertId) {
    const alert = activeAlerts.find(a => a.id == alertId);
    if (alert) {
        alert.acknowledged = true;

        // Update in history as well
        const historyAlert = alertHistory.find(a => a.id == alertId);
        if (historyAlert) {
            historyAlert.acknowledged = true;
        }

        updateAlertCounter();
        loadAlertHistory();

        // Send to server
        if (socket && socket.connected) {
            socket.emit('acknowledge-alert', alertId);
        }
    }
}

function clearAllAlerts() {
    if (confirm('Are you sure you want to clear all alerts? This will acknowledge all active alerts.')) {
        activeAlerts.forEach(alert => alert.acknowledged = true);
        alertHistory.forEach(alert => alert.acknowledged = true);

        updateAlertCounter();
        loadAlertHistory();

        // Send to server
        if (socket && socket.connected) {
            socket.emit('clear-all-alerts');
        }

        showMessage('All alerts cleared', 'success');
    }
}

function testAlert() {
    createAlert(
        'system',
        'medium',
        'Test Alert',
        'This is a test alert to verify the alert system is working correctly.',
        { test: true }
    );
}

// Alert Detection Functions
function checkSuspiciousActivity(member) {
    if (!alertSettings.suspiciousActivity) return;

    // Check for rapid successive sign-ins
    const recentSignIns = members.filter(m =>
        m.studentId === member.studentId &&
        (Date.now() - new Date(m.timestamp).getTime()) < 300000 // 5 minutes
    );

    if (recentSignIns.length > 1) {
        createAlert(
            'suspicious',
            'high',
            'Rapid Sign-in Detected',
            `${member.fullName} (${member.studentId}) has multiple sign-ins within 5 minutes.`,
            { member: member, count: recentSignIns.length }
        );
    }

    // Check for unusual time patterns
    const hour = new Date(member.timestamp).getHours();
    if (hour < 6 || hour > 22) {
        createAlert(
            'suspicious',
            'medium',
            'Unusual Time Sign-in',
            `${member.fullName} signed in at ${new Date(member.timestamp).toLocaleTimeString()} - outside normal hours.`,
            { member: member, hour: hour }
        );
    }
}

function checkGeofenceViolation(member) {
    if (!alertSettings.geofenceViolations || !geofenceEnabled || !allowedLocation || !member.location) return;

    const distance = calculateDistance(
        member.location.latitude,
        member.location.longitude,
        allowedLocation.latitude,
        allowedLocation.longitude
    );

    if (distance > geofenceDistance) {
        createAlert(
            'geofence',
            'high',
            'Geofence Violation',
            `${member.fullName} (${member.studentId}) signed in ${Math.round(distance)}m from meeting location (limit: ${geofenceDistance}m).`,
            { member: member, distance: Math.round(distance), limit: geofenceDistance }
        );
    }
}

function checkDeviceAnomaly(member) {
    if (!alertSettings.deviceAnomalies) return;

    // Check if device was already used
    const deviceUsage = members.filter(m => m.deviceId === member.deviceId);
    if (deviceUsage.length > 1) {
        createAlert(
            'device',
            'medium',
            'Device Reuse Detected',
            `Device ${member.deviceId} has been used by multiple members: ${deviceUsage.map(m => m.fullName).join(', ')}.`,
            { deviceId: member.deviceId, users: deviceUsage }
        );
    }

    // Check for suspicious device patterns
    if (member.deviceId && member.deviceId.includes('bot') || member.deviceId.includes('automated')) {
        createAlert(
            'device',
            'high',
            'Suspicious Device Detected',
            `Potentially automated device detected: ${member.deviceId} used by ${member.fullName}.`,
            { member: member }
        );
    }
}

function checkSystemHealth() {
    if (!alertSettings.systemHealth) return;

    const now = Date.now();
    const timeSinceLastHeartbeat = now - systemHealthStatus.lastHeartbeat;

    // Check connection health
    if (!systemHealthStatus.serverConnected) {
        createAlert(
            'system',
            'critical',
            'Server Connection Lost',
            'Connection to the server has been lost. Real-time sync is not available.',
            { connectionStatus: 'disconnected' }
        );
    } else if (timeSinceLastHeartbeat > 60000) { // 1 minute
        createAlert(
            'system',
            'medium',
            'Connection Quality Degraded',
            'Server connection quality has degraded. Some features may be slower.',
            { lastHeartbeat: systemHealthStatus.lastHeartbeat }
        );
    }

    // Check for high member count
    if (members.length > 100) {
        createAlert(
            'system',
            'low',
            'High Member Count',
            `${members.length} members have signed in. Consider monitoring system performance.`,
            { memberCount: members.length }
        );
    }
}

// Initialize alert system
function initializeAlertSystem() {
    // Load alert settings from localStorage
    const savedSettings = localStorage.getItem('choc-alert-settings');
    if (savedSettings) {
        alertSettings = { ...alertSettings, ...JSON.parse(savedSettings) };
    }

    // Update UI checkboxes
    document.getElementById('enable-suspicious-alerts').checked = alertSettings.suspiciousActivity;
    document.getElementById('enable-geofence-alerts').checked = alertSettings.geofenceViolations;
    document.getElementById('enable-device-alerts').checked = alertSettings.deviceAnomalies;
    document.getElementById('enable-system-alerts').checked = alertSettings.systemHealth;

    // Start system health monitoring
    setInterval(checkSystemHealth, 30000); // Check every 30 seconds

    // Update alert counter
    updateAlertCounter();

    console.log('🚨 Alert system initialized');
}

// Enhanced member sign-in with alert checks
function enhancedMemberSignIn(memberData) {
    // Run alert checks after successful sign-in
    setTimeout(() => {
        const member = members.find(m => m.studentId === memberData.studentId);
        if (member) {
            checkSuspiciousActivity(member);
            checkGeofenceViolation(member);
            checkDeviceAnomaly(member);
        }
    }, 1000);
}

// Update connection status for system health
function updateSystemHealth(connected) {
    systemHealthStatus.serverConnected = connected;
    systemHealthStatus.lastHeartbeat = Date.now();

    if (connected) {
        systemHealthStatus.connectionQuality = 'good';
    }
}
// Sign-In Window Display Functions
function updateSignInWindowDisplay() {
    const displayStartTime = document.getElementById('display-start-time');
    const displayEndTime = document.getElementById('display-end-time');
    const windowStatusIndicator = document.getElementById('window-status-indicator');
    const timeRemaining = document.getElementById('time-remaining');

    // Get current time for calculations
    const now = new Date();

    // Update start and end times
    if (displayStartTime) {
        displayStartTime.textContent = signInWindow.start || 'Not Set';
    }
    if (displayEndTime) {
        displayEndTime.textContent = signInWindow.end || 'Not Set';
    }

    // Determine window status and update indicator
    if (!signInEnabled) {
        // Sign-in is disabled
        if (windowStatusIndicator) {
            windowStatusIndicator.textContent = 'DISABLED';
            windowStatusIndicator.style.background = '#6b7280';
        }
        if (timeRemaining) {
            timeRemaining.textContent = '⚠️ Sign-in is currently disabled by staff';
            timeRemaining.style.color = '#6b7280';
        }
    } else if (!signInWindow.start || !signInWindow.end) {
        // No time window set
        if (windowStatusIndicator) {
            windowStatusIndicator.textContent = 'NO SCHEDULE';
            windowStatusIndicator.style.background = '#d97706';
        }
        if (timeRemaining) {
            timeRemaining.textContent = '⏰ No sign-in schedule has been set';
            timeRemaining.style.color = '#d97706';
        }
    } else {
        // Time window is set, check if we're in it
        const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
            now.getMinutes().toString().padStart(2, '0');
        const isInWindow = currentTime >= signInWindow.start && currentTime <= signInWindow.end;

        if (isInWindow) {
            // Currently in sign-in window
            if (windowStatusIndicator) {
                windowStatusIndicator.textContent = 'OPEN';
                windowStatusIndicator.style.background = '#059669';
            }

            // Calculate time remaining
            const endTime = parseTime(signInWindow.end);
            const currentMinutes = now.getHours() * 60 + now.getMinutes();
            const endMinutes = endTime.hours * 60 + endTime.minutes;
            const remainingMinutes = endMinutes - currentMinutes;

            if (timeRemaining) {
                if (remainingMinutes > 60) {
                    const hours = Math.floor(remainingMinutes / 60);
                    const mins = remainingMinutes % 60;
                    timeRemaining.textContent = `✅ Sign-in closes in ${hours}h ${mins}m`;
                } else if (remainingMinutes > 0) {
                    timeRemaining.textContent = `✅ Sign-in closes in ${remainingMinutes} minutes`;
                } else {
                    timeRemaining.textContent = '⏰ Sign-in window is closing soon';
                }
                timeRemaining.style.color = '#059669';
            }
        } else {
            // Outside sign-in window
            if (windowStatusIndicator) {
                windowStatusIndicator.textContent = 'CLOSED';
                windowStatusIndicator.style.background = '#dc2626';
            }

            // Calculate time until next opening
            const startTime = parseTime(signInWindow.start);
            const currentMinutes = now.getHours() * 60 + now.getMinutes();
            const startMinutes = startTime.hours * 60 + startTime.minutes;

            if (timeRemaining) {
                if (currentTime < signInWindow.start) {
                    // Before start time today
                    const minutesUntilStart = startMinutes - currentMinutes;
                    if (minutesUntilStart > 60) {
                        const hours = Math.floor(minutesUntilStart / 60);
                        const mins = minutesUntilStart % 60;
                        timeRemaining.textContent = `⏰ Sign-in opens in ${hours}h ${mins}m`;
                    } else {
                        timeRemaining.textContent = `⏰ Sign-in opens in ${minutesUntilStart} minutes`;
                    }
                } else {
                    // After end time today - opens tomorrow
                    const minutesUntilTomorrow = (24 * 60) - currentMinutes + startMinutes;
                    const hours = Math.floor(minutesUntilTomorrow / 60);
                    timeRemaining.textContent = `⏰ Sign-in opens tomorrow at ${signInWindow.start}`;
                }
                timeRemaining.style.color = '#dc2626';
            }
        }
    }
}

function parseTime(timeString) {
    if (!timeString) return { hours: 0, minutes: 0 };
    const [hours, minutes] = timeString.split(':').map(Number);
    return { hours, minutes };
}

function formatTimeRemaining(minutes) {
    if (minutes <= 0) return 'Now';

    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;

    if (hours > 0) {
        return `${hours}h ${mins}m`;
    } else {
        return `${mins}m`;
    }
}

// Enhanced clock update function
function updateClockAndDisplay() {
    // Update the main clock
    updateClock();

    // Update the sign-in window display
    updateSignInWindowDisplay();
}

// Initialize sign-in window display
function initializeSignInWindowDisplay() {
    // Update display immediately
    updateSignInWindowDisplay();

    // Update every second for real-time countdown
    setInterval(updateSignInWindowDisplay, 1000);

    console.log('📅 Sign-in window display initialized');
}
// Volunteer Service Functions
function checkVolunteerStatus() {
    console.log('🧪 checkVolunteerStatus called');

    const studentId = document.getElementById('volunteer-check-id').value.trim();
    console.log('📝 Student ID:', studentId);

    if (!studentId) {
        showMessage('Please enter your Student ID', 'error');
        return;
    }

    // Check if student is currently signed in for volunteer service
    const activeVolunteer = activeVolunteers.find(v => v.studentId === studentId);
    console.log('🔍 Active volunteer found:', !!activeVolunteer);

    if (activeVolunteer) {
        // Show sign-out form
        showVolunteerSignOutForm(activeVolunteer);
    } else {
        // Show sign-in form
        showVolunteerSignInForm(studentId);
    }
}

function showVolunteerSignInForm(studentId = '') {
    console.log('🧪 showVolunteerSignInForm called with studentId:', studentId);

    const signInContainer = document.getElementById('volunteer-signin-form-container');
    const signOutContainer = document.getElementById('volunteer-signout-form-container');

    console.log('📋 Sign-in container found:', !!signInContainer);
    console.log('📋 Sign-out container found:', !!signOutContainer);

    signInContainer.classList.remove('hidden');
    signOutContainer.classList.add('hidden');

    // Pre-fill student ID if provided
    if (studentId) {
        const studentIdField = document.getElementById('volunteer-student-id');
        if (studentIdField) {
            studentIdField.value = studentId;
            console.log('✅ Pre-filled student ID');
        } else {
            console.log('❌ Student ID field not found');
        }
    }

    console.log('✅ Volunteer sign-in form should now be visible');
}

// Test function for debugging volunteer workflow
function testVolunteerWorkflow() {
    console.log('🧪 Testing volunteer workflow...');

    // Test 1: Check if elements exist
    const checkId = document.getElementById('volunteer-check-id');
    const signInContainer = document.getElementById('volunteer-signin-form-container');
    const signOutContainer = document.getElementById('volunteer-signout-form-container');
    const form = document.getElementById('volunteer-signin-form');

    console.log('Elements check:');
    console.log('- volunteer-check-id:', !!checkId);
    console.log('- volunteer-signin-form-container:', !!signInContainer);
    console.log('- volunteer-signout-form-container:', !!signOutContainer);
    console.log('- volunteer-signin-form:', !!form);

    // Test 2: Check socket connection
    console.log('Socket connected:', socket && socket.connected);

    // Test 3: Check activeVolunteers array
    console.log('Active volunteers:', activeVolunteers.length);

    // Test 4: Simulate form reveal
    if (checkId && signInContainer) {
        checkId.value = 'TEST123';
        signInContainer.classList.remove('hidden');
        console.log('✅ Test form revealed');

        // Pre-fill form for testing
        const fullName = document.getElementById('volunteer-full-name');
        const studentId = document.getElementById('volunteer-student-id');
        const gradeLevel = document.getElementById('volunteer-grade-level');
        const serviceType = document.getElementById('volunteer-service-type');

        if (fullName) fullName.value = 'Test User';
        if (studentId) studentId.value = 'TEST123';
        if (gradeLevel) gradeLevel.value = '11';
        if (serviceType) serviceType.value = 'Testing';

        console.log('✅ Test form pre-filled');
    }

    alert('Check console for test results. Form should now be visible and pre-filled.');
}

function showVolunteerSignOutForm(volunteer) {
    document.getElementById('volunteer-signin-form-container').classList.add('hidden');
    document.getElementById('volunteer-signout-form-container').classList.remove('hidden');

    // Display current volunteer info
    const infoContainer = document.getElementById('current-volunteer-info');
    const signInTime = new Date(volunteer.signInTime).toLocaleString();
    const duration = Math.round((Date.now() - new Date(volunteer.signInTime).getTime()) / (1000 * 60)); // minutes

    infoContainer.innerHTML = `
        <div style="font-size: 0.9em;">
            <strong>${volunteer.fullName}</strong> (ID: ${volunteer.studentId})<br>
            Service: ${volunteer.serviceType}<br>
            Signed in: ${signInTime}<br>
            Duration: ${Math.floor(duration / 60)}h ${duration % 60}m
        </div>
    `;
}

async function submitVolunteerSignIn() {
    const fullName = document.getElementById('volunteer-full-name').value.trim();
    const studentId = document.getElementById('volunteer-student-id').value.trim();
    const gradeLevel = document.getElementById('volunteer-grade-level').value;
    const serviceType = document.getElementById('volunteer-service-type').value.trim();

    if (!fullName || !studentId || !gradeLevel || !serviceType) {
        showMessage('Please fill in all fields', 'error');
        return;
    }

    // Check if already signed in
    if (activeVolunteers.some(v => v.studentId === studentId)) {
        showMessage('You are already signed in for volunteer service', 'error');
        return;
    }

    // Check for blacklisted student ID
    if (blacklistedIds.some(item => item.studentId === studentId)) {
        showMessage('This student ID is currently restricted. Please contact staff.', 'error');
        return;
    }

    const deviceId = getDeviceId();

    // Show loading message
    showMessage('Signing in for volunteer service...', 'info');

    // Get current location for tracking
    let memberLocation = null;
    try {
        if (navigator.geolocation) {
            memberLocation = await getCurrentLocation();
        }
    } catch (error) {
        console.log('⚠️ Could not capture volunteer location:', error.message);
    }

    // Send to server
    if (socket && socket.connected) {
        const volunteerData = {
            fullName,
            studentId,
            gradeLevel: parseInt(gradeLevel),
            serviceType,
            deviceId: deviceId,
            location: memberLocation,
            signInTime: new Date().toISOString()
        };

        socket.emit('volunteer-signin', volunteerData);
    } else {
        showMessage('Not connected to server. Please refresh the page to connect.', 'error');
    }
}

function submitVolunteerSignOut() {
    const studentId = document.getElementById('volunteer-check-id').value.trim();
    const summary = document.getElementById('volunteer-summary').value.trim();

    const volunteer = activeVolunteers.find(v => v.studentId === studentId);
    if (!volunteer) {
        showMessage('Volunteer session not found', 'error');
        return;
    }

    // Send to server
    if (socket && socket.connected) {
        socket.emit('volunteer-signout', {
            studentId: studentId,
            signOutTime: new Date().toISOString(),
            summary: summary
        });
    } else {
        showMessage('Not connected to server. Please refresh the page to connect.', 'error');
    }
}

// Update clock function to handle both meeting and volunteer buttons
function updateClock() {
    const now = new Date();
    const timeString = now.toLocaleTimeString();
    const timeElement = document.getElementById('current-time');

    if (timeElement) {
        timeElement.textContent = timeString;
        console.log('Clock updated:', timeString);
    } else {
        console.error('Clock element not found!');
    }

    // Update device status
    const deviceStatusEl = document.getElementById('device-status-text');
    if (deviceStatusEl) {
        if (hasDeviceSignedIn()) {
            deviceStatusEl.textContent = 'Device Status: Already signed in ✅';
            deviceStatusEl.style.color = '#059669';
        } else {
            deviceStatusEl.textContent = 'Device Status: Ready to sign in 🟡';
            deviceStatusEl.style.color = '#d97706';
        }
    }

    // Check if meeting sign-in window should be active
    if (signInWindow.start && signInWindow.end && signInEnabled) {
        const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
            now.getMinutes().toString().padStart(2, '0');
        const isInWindow = currentTime >= signInWindow.start && currentTime <= signInWindow.end;
        const deviceAllowed = !hasDeviceSignedIn();
        const locationAllowed = !geofenceEnabled || isWithinGeofence();

        if (isInWindow && deviceAllowed && locationAllowed) {
            document.getElementById('sign-in-status').textContent = 'Sign-in: Open';
            const meetingBtn = document.getElementById('meeting-btn');
            if (meetingBtn) meetingBtn.disabled = false;
        } else {
            // Provide specific reason why sign-in is closed
            let reason = 'Sign-in: Closed';
            if (!isInWindow) {
                reason = 'Sign-in: Outside time window';
            } else if (!deviceAllowed) {
                reason = 'Sign-in: Device already used';
            } else if (geofenceEnabled && !locationAllowed) {
                reason = 'Sign-in: Not arrived at meeting';
            }

            document.getElementById('sign-in-status').textContent = reason;
            const meetingBtn = document.getElementById('meeting-btn');
            if (meetingBtn) meetingBtn.disabled = true;
        }
    } else {
        document.getElementById('sign-in-status').textContent = 'Sign-in: Closed';
        const meetingBtn = document.getElementById('meeting-btn');
        if (meetingBtn) meetingBtn.disabled = true;
    }

    // Volunteer service is always available (no time restrictions)
    const volunteerBtn = document.getElementById('volunteer-btn');
    if (volunteerBtn) volunteerBtn.disabled = false;
}

// Direct socket test function for debugging
function testDirectVolunteerSignIn() {
    console.log('🧪 Testing direct volunteer sign-in...');

    if (!socket || !socket.connected) {
        console.log('❌ Socket not connected');
        alert('Socket not connected! Please refresh the page.');
        return;
    }

    const testData = {
        fullName: 'Test User',
        studentId: 'TEST123',
        gradeLevel: 11,
        serviceType: 'Testing Direct Socket',
        deviceId: getDeviceId(),
        location: null,
        signInTime: new Date().toISOString()
    };

    console.log('📤 Sending test volunteer data:', testData);
    socket.emit('volunteer-signin', testData);

    alert('Test data sent! Check server logs and console for response.');
}

// Make test function available globally
window.testDirectVolunteerSignIn = testDirectVolunteerSignIn;