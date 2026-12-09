import type { HeliosApi } from '../../preload/index'

declare global {
  interface Window {
    helios: HeliosApi
  }
}

export const helios = (): HeliosApi => window.helios
