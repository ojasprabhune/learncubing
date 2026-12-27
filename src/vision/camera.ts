// The webcam. Frames are cut to a fixed size in the middle and handed over as plain pixels.

export const W = 640
export const H = 360

export class Camera {
  private stream: MediaStream | null = null
  private canvas = document.createElement('canvas')
  private pen = this.canvas.getContext('2d', { willReadFrequently: true })!
  video: HTMLVideoElement | null = null

  static get available() { return !!navigator.mediaDevices?.getUserMedia }

  async start(video: HTMLVideoElement): Promise<void> {
    this.canvas.width = W
    this.canvas.height = H
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: W }, height: { ideal: H }, facingMode: 'user' } })
    this.video = video
    video.srcObject = this.stream
    video.muted = true
    video.playsInline = true
    await video.play()
  }

  /** One frame, unmirrored, cropped to the widest 16 by 9 piece. Null until the camera is warm. */
  grab(): Uint8ClampedArray | null {
    const v = this.video
    if (!v || v.readyState < 2 || !v.videoWidth) return null
    const wide = v.videoWidth / v.videoHeight
    const sw = wide > W / H ? v.videoHeight * (W / H) : v.videoWidth
    const sh = wide > W / H ? v.videoHeight : v.videoWidth * (H / W)
    this.pen.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, W, H)
    return this.pen.getImageData(0, 0, W, H).data
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    if (this.video) this.video.srcObject = null
  }
}

export const describeError = (e: unknown): string => {
  const name = (e as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return "The browser didn't allow the camera. Allow it for this site, or use Auto."
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found. Use Auto instead.'
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, or use Auto.'
  return "The camera couldn't start. Use Auto instead."
}
