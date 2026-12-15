import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { Button } from '../Button';
import { Column } from '../Column';
import {
  ensureFocusRingStyle,
  FOCUS_RING_CSS,
  FOCUS_RING_STYLE_ID,
  focusRingProps,
  resetFocusRingStyle,
} from '../focusRing';
import { TextLink } from '../TextLink';
import { color, layout } from '../tokens';

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;

/** Um `document` com `<head>` que só guarda os `<style>` postos. */
function fakeDocument() {
  const appended: { id: string; textContent: string }[] = [];
  return {
    appended,
    doc: {
      head: { appendChild: (node: { id: string; textContent: string }) => appended.push(node) },
      createElement: () => ({ id: '', textContent: '' }),
      getElementById: (id: string) => appended.find((node) => node.id === id) ?? null,
    },
  };
}

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  resetFocusRingStyle();
});

describe('Foco visível por teclado (4.2, UX-DR145)', () => {
  it('no web, a regra de 4 px em azul só no :focus-visible vai ao <head> uma vez', () => {
    Platform.OS = 'web';
    const { appended, doc } = fakeDocument();
    globals.document = doc;
    ensureFocusRingStyle();
    ensureFocusRingStyle();
    expect(appended).toHaveLength(1);
    expect(appended[0]!.id).toBe(FOCUS_RING_STYLE_ID);
    expect(appended[0]!.textContent).toBe(FOCUS_RING_CSS);
    expect(FOCUS_RING_CSS).toContain(`[data-focus-ring]:focus-visible{outline:4px solid ${color.blue}`);
    expect(focusRingProps()).toEqual({ dataSet: { focusRing: 'on' } });
  });

  it('no Android, nada: nem atributo nem <style>', () => {
    Platform.OS = 'android';
    const { appended, doc } = fakeDocument();
    globals.document = doc;
    expect(focusRingProps()).toEqual({});
    ensureFocusRingStyle();
    expect(appended).toHaveLength(0);
  });

  it('Button e TextLink levam o atributo no web e não mudam o visual', async () => {
    Platform.OS = 'web';
    await render(
      <>
        <Button label="ENTRAR" onPress={() => {}} />
        <TextLink label="Política de privacidade" onPress={() => {}} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'ENTRAR' }).props.dataSet).toEqual({ focusRing: 'on' });
    expect(screen.getByRole('button', { name: 'Política de privacidade' }).props.dataSet).toEqual({ focusRing: 'on' });
  });

  it('no Android, o Button segue sem o atributo', async () => {
    Platform.OS = 'android';
    await render(<Button label="ENTRAR" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'ENTRAR' }).props.dataSet).toBeUndefined();
  });
});

describe('Column (4.2)', () => {
  const maxWidth = (wide: boolean) => {
    const style = screen.getByTestId('column').props.style as unknown;
    const flat = ([] as unknown[]).concat(style).filter(Boolean) as { maxWidth?: unknown }[];
    return { wide, maxWidth: flat.reduce<unknown>((value, entry) => entry.maxWidth ?? value, undefined) };
  };

  it('fora do Painel, a coluna de 440; no Painel (wide), a largura toda', async () => {
    const view = await render(<Column>{null}</Column>);
    expect(maxWidth(false).maxWidth).toBe(layout.columnMax);
    await view.rerender(<Column wide>{null}</Column>);
    expect(maxWidth(true).maxWidth).toBe('100%');
  });
});
