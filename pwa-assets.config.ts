import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

const BRAND_BLUE = '#0061a4';

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: {
      ...minimal2023Preset.maskable,
      resizeOptions: { background: BRAND_BLUE },
    },
    apple: {
      ...minimal2023Preset.apple,
      resizeOptions: { background: BRAND_BLUE },
    },
  },
  images: ['public/favicon.svg'],
});
