// SPDX-License-Identifier: MIT
// En el lugar de ../web/src/themes/index.ts: un solo tema, el KDE de unkernel, con la barra de título en español.
import { Titulo } from "./Titulo.tsx";

export type { ThemeInfo, ThemeModule, ThemeParts, WindowTitleProps } from "../../web/src/themes/types.ts";

const TEMA = { parts: { WindowTitle: Titulo } };
export const useTheme = () => TEMA;
