import {Config} from '@remotion/cli/config';

// Réglages de rendu communs. Le format (1080x1920, 30 i/s) et la durée viennent
// des fichiers de style et de la voix off, via calculateMetadata dans Root.tsx.
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setCodec('h264');
Config.setCrf(20);
Config.setPixelFormat('yuv420p');
Config.setOverwriteOutput(true);
// Une image manquante ne doit pas bloquer le rendu : on laisse un délai
// raisonnable au chargement, le repli graphique prend le relais en cas d'erreur.
Config.setDelayRenderTimeoutInMilliseconds(60000);
