# CHOC Administration Access System

## New Two-Tier Access System ✅

The CHOC Meeting Sign-In Portal now has a two-tier access system with different permission levels:

### 🏥 Officer Access
**Password:** `CHOC12345`

**Features Available:**
- Member Sign-In Window Control (start/end times)
- Member Management (view, clear, export)
- Device Security (reset device sign-ins)
- Meeting Location Description

**Purpose:** Basic meeting management for officers

### 🔐 Administration Access
**Password:** `Alcremie2026`

**Features Available:**
- Proximity Monitoring (view member locations with GPS coordinates)
- Geofencing Control (set meeting location, enable/disable geofencing)
- Advanced location tracking and verification

**Purpose:** Advanced security and location monitoring for administrators

## How to Access:

1. Go to http://localhost:3001
2. Click "Staff Access" 
3. Enter one of the access codes:
   - `CHOC12345` for Officer Access
   - `Alcremie2026` for Administration Access

## Security Features Moved to Administration:

### Proximity Monitoring
- View exact GPS coordinates where members signed in
- Distance calculations from meeting location
- Map integration with "View on Maps" buttons
- Identify suspicious sign-ins (home vs. school locations)

### Geofencing Control
- Set meeting location using GPS
- Enable/disable location-based restrictions
- Adjust geofence distance (10m - 500m)
- Real-time location verification

## Benefits of Two-Tier System:

1. **Security Separation:** Sensitive location tracking features require higher-level access
2. **Role-Based Access:** Officers get meeting management, Admins get security monitoring
3. **Simplified Interface:** Officers see only what they need for basic operations
4. **Enhanced Security:** Location data and geofencing controls are protected by separate password

## Access Codes Summary:
- **Officer:** `CHOC12345` (basic meeting management)
- **Admin:** `Alcremie2026` (advanced security & location features)

The system maintains all existing functionality while providing better security and role separation.