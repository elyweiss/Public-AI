import React from 'react';
import {Composition, staticFile} from 'remotion';
import {Danse} from './Danse';
import {FPS, H, W} from './outils';
/** La durée vient de plan.json, écrit par regie.py d'après la musique. */
export const Racine = () => <Composition id="Danse" component={Danse} width={W} height={H} fps={FPS} durationInFrames={1} calculateMetadata={async () => ({durationInFrames: (await (await fetch(staticFile('plan.json'))).json()).images})} />;
