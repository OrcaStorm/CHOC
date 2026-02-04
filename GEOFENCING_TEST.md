# Geofencing Test Checklist

## How to Test Geofencing

### Step 1: Enable Geofencing (Staff Dashboard)
1. Open the website
2. Click "🔐 Staff Access"
3. Enter officer code: `CHOC12345`
4. Scroll to "Geofencing Control" section
5. Click "📍 Set Meeting Location" (this captures your current location)
6. Wait for success message
7. Click "🔒 Enable Geofencing" (button should turn green)
8. Adjust the distance slider to your desired range (e.g., 10m for testing)

### Step 2: Test Sign-In
1. Go back to main menu
2. Check the console (F12 → Console tab)
3. Try to sign in as a member
4. Look for these console messages:

**If geofencing is working:**
```
🔍 Geofencing Check: {
  geofenceEnabled: true,
  geofenceDistance: 10,
  hasAllowedLocation: true,
  hasCurrentLocation: true,
  isWithinGeofence: false
}
📍 Distance check: {
  distance: "XXXm",
  maxAllowed: "10m",
  withinRange: false
}
```

**If geofencing is bypassed (BUG):**
```
⚠️ Geofencing bypassed: {
  geofenceEnabled: false,  ← Should be true!
  hasAllowedLocation: false,  ← Should be true!
  hasCurrentLocation: false  ← Should be true!
}
```

### Common Issues:

**Issue 1: Geofencing not enabled**
- Solution: Make sure you clicked "🔒 Enable Geofencing" in staff dashboard
- The button should show "Enabled" and be green

**Issue 2: Meeting location not set**
- Solution: Click "📍 Set Meeting Location" first
- You should see "Current location: [coordinates]"

**Issue 3: Browser location not working**
- Solution: Allow location permissions when prompted
- Check browser settings for location access
- Try using HTTPS (required for Safari)

**Issue 4: Distance slider not syncing**
- Solution: Check console for "Geofence distance updated to: XXm"
- Refresh the page and check if slider value persists

### Expected Behavior:
✅ When you're OUTSIDE the radius → Sign-in button should be disabled or show error
✅ When you're INSIDE the radius → Sign-in button should be enabled
✅ Distance slider changes should update immediately
✅ All devices should sync the same geofence settings

### Debug Commands (paste in console):
```javascript
// Check current geofencing state
console.log({
  geofenceEnabled,
  geofenceDistance,
  allowedLocation,
  currentLocation,
  isWithinGeofence: isWithinGeofence()
});

// Force location update
requestLocationPermission();
```
