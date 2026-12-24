import React from 'react';
import {Composition, continueRender, delayRender} from 'remotion';
import '@fontsource/poppins/latin-600.css';
import {Film} from './Film';
import {FPS, H, W} from './outils';
import voix from './voix.json';

const pol = delayRender('police'); document.fonts.load('600 60px Poppins').then(() => continueRender(pol));
export const Racine = () => <Composition id="Demo" component={Film} width={W} height={H} fps={FPS} durationInFrames={Math.round(voix.fin * FPS)} />;
