import type { TrackingError } from '../types/tracking';

export function checkCameraEnvironment(
  isSecureContext: boolean,
  hostname: string,
  hasMediaDevices: boolean
): TrackingError | null {
  const isLocalhost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

  if (!isSecureContext && !isLocalhost) {
    return {
      kind: 'insecure-context',
      title: 'Secure Connection Required',
      message:
        'Browsers only allow live camera access over HTTPS or localhost.',
      hint: 'Open this app using an https:// URL (such as your Cloudflare Pages deployment).',
    };
  }

  if (!hasMediaDevices) {
    return {
      kind: 'unsupported',
      title: 'Camera API Unavailable',
      message: 'This browser does not expose camera access for web apps.',
      hint: 'Try opening VisionTrack AI in the latest Chrome, Safari, Edge, or Firefox.',
    };
  }

  return null;
}

export function classifyCameraError(err: unknown): TrackingError {
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name: unknown }).name)
      : '';
  const detail =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      kind: 'permission-denied',
      title: 'Camera Permission Denied',
      message: 'Access to your camera was blocked by the browser or device settings.',
      hint: 'Allow camera permission for this site in your address bar or settings, then tap Retry.',
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return {
      kind: 'no-camera',
      title: 'No Camera Found',
      message: 'We could not detect an available camera on this device.',
      hint: 'Connect a webcam or enable your built-in camera, then tap Retry.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      kind: 'camera-in-use',
      title: 'Camera Is Busy',
      message: 'Another app or browser tab is currently using your camera.',
      hint: 'Close other video apps or tabs using the camera, then tap Retry.',
    };
  }

  if (name === 'SecurityError') {
    return {
      kind: 'insecure-context',
      title: 'Camera Blocked by Security Policy',
      message: 'The browser prevented camera access in this context.',
      hint: 'Ensure you are on HTTPS and not inside a restricted frame without camera permission.',
    };
  }

  return {
    kind: 'unknown',
    title: 'Unable to Start Camera',
    message: detail || 'An unexpected error occurred while accessing your camera.',
    hint: 'Check your device camera settings and tap Retry.',
  };
}

export function classifyModelError(err: unknown): TrackingError {
  const detail =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : '';

  return {
    kind: 'model-load-failed',
    title: 'Tracking Model Failed to Load',
    message:
      detail ||
      'Could not download the on-device MediaPipe Holistic model from the CDN.',
    hint: 'Verify your internet connection for the initial model load, then tap Retry.',
  };
}
