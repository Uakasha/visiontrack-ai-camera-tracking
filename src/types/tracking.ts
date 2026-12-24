export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
  presence?: number;
}

export interface HolisticFrameResult {
  faceLandmarks: NormalizedLandmark[];
  poseLandmarks: NormalizedLandmark[];
  leftHandLandmarks: NormalizedLandmark[];
  rightHandLandmarks: NormalizedLandmark[];
}

export interface LayerVisibility {
  hands: boolean;
  face: boolean;
  eyesMouth: boolean;
  body: boolean;
}

export interface TrackingStatus {
  fps: number;
  handsCount: 0 | 1 | 2;
  fingersCount: number;
  landmarksCount: number;
  faceDetected: boolean;
  bodyDetected: boolean;
  delegate: 'GPU' | 'CPU' | null;
}

export type CameraFacing = 'user' | 'environment';

export type EnginePhase =
  | 'idle'
  | 'requesting-camera'
  | 'loading-model'
  | 'running'
  | 'error';

export type CameraErrorKind =
  | 'permission-denied'
  | 'no-camera'
  | 'camera-in-use'
  | 'insecure-context'
  | 'unsupported'
  | 'model-load-failed'
  | 'unknown';

export interface TrackingError {
  kind: CameraErrorKind;
  title: string;
  message: string;
  hint: string;
}

export interface ModelLoadProgress {
  stage: string;
  percent: number;
}

export type ToastTone = 'ready' | 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  detail?: string;
  tone: ToastTone;
  withCheckmark?: boolean;
}
