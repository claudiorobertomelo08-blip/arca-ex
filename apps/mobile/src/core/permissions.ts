// ============================================================================
// ARKA EX — Native Device Permissions Helpers (Camera & Notifications)
// Uses expo-camera & expo-notifications gracefully with clear PT-BR status.
// ============================================================================

import { Camera } from 'expo-camera';
import * as Notifications from 'expo-notifications';

export type NativePermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export async function getCameraPermissionState(): Promise<NativePermissionState> {
  try {
    const res = await Camera.getCameraPermissionsAsync();
    if (res.granted) return 'granted';
    return res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestCameraPermission(): Promise<NativePermissionState> {
  try {
    const res = await Camera.requestCameraPermissionsAsync();
    if (res.granted) return 'granted';
    return res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function getNotificationPermissionState(): Promise<NativePermissionState> {
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.granted || res.status === 'granted') return 'granted';
    return res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestNotificationPermission(): Promise<NativePermissionState> {
  try {
    const res = await Notifications.requestPermissionsAsync();
    if (res.granted || res.status === 'granted') return 'granted';
    return res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}
