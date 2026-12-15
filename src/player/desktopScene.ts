// A cena do player no computador (7.2). No layout de computador, a moldura
// desenha a cena à esquerda do painel; a Atividade que tem cena no conteúdo (o
// Diálogo e a Fala) diz qual é e a pose de Alex, e põe o resto no painel. Fora
// do layout de computador (o celular, o Android, a prévia do Painel), o
// contexto é `null` e os Tipos desenham a própria cena, como antes.
import { createContext, useContext } from 'react';

import type { AlexPose } from '../ui/art/alexSvg';

/** O que a Atividade diz da cena: o cenário do conteúdo (ausente: o quarto) e Alex (`null`: sem Alex). */
export type SceneReport = {
  scene: string | null | undefined;
  pose: AlexPose | null;
};

export type DesktopScene = {
  /** A Atividade na tela diz a cena e a pose; vale até a próxima Atividade. */
  report: (scene: SceneReport) => void;
};

export const DesktopSceneContext = createContext<DesktopScene | null>(null);

/** `null` fora do layout de computador: aí a Atividade desenha a própria cena. */
export const useDesktopScene = () => useContext(DesktopSceneContext);
