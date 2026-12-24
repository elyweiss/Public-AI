import React from 'react';
import {Composition, continueRender, delayRender} from 'remotion';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/poppins/latin-800.css';
import {Film} from './Film';
import {FPS, H, W} from './outils';
import voix from './voix.json';

const pol = delayRender('police'); Promise.all([document.fonts.load('700 74px Poppins'), document.fonts.load('800 74px Poppins')]).then(() => continueRender(pol));
export const Racine = () => <Composition id="Demo" component={Film} width={W} height={H} fps={FPS} durationInFrames={Math.round(voix.fin * FPS)} />;
