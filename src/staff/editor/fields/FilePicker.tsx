import { View } from 'react-native';

/** O arquivo escolhido: o `File` do navegador (nome, tipo e tamanho). */
export type PickedFile = Blob & { name: string };

export type FilePickerProps = {
  label: string;
  /** Os tipos que o seletor do navegador oferece (`image/png,image/jpeg`). */
  accept: string;
  /** O arquivo escolhido, ou `null` quando a escolha é desfeita. */
  onPick: (file: PickedFile | null) => void;
  disabled?: boolean;
  testID?: string;
};

/**
 * O campo de arquivo do envio de imagem (8.6). O Painel só existe no web (`FilePicker.web.tsx`);
 * fora dele (e nos testes do jest, que resolvem este arquivo) não há seletor: só o ponto onde a
 * escolha chega, pelo evento `pick`.
 */
export function FilePicker({ label, onPick, testID }: FilePickerProps) {
  return <View accessibilityLabel={label} testID={testID} {...({ onPick } as Record<string, unknown>)} />;
}
