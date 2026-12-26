import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { CatalogCategory } from '@/domain/catalog';
import { Colors } from '@/theme/colors';

/** Outline drawings on a 48×48 grid. */
const PATHS: Record<CatalogCategory, string> = {
  top: 'M17 9 L8 14 L11 22 L15 20 V39 H33 V20 L37 22 L40 14 L31 9 Q24 15 17 9 Z',
  bottom: 'M15 8 H33 L36 40 H27 L24 19 L21 40 H12 Z M15 13 H33',
  dress: 'M18 8 V13 Q24 18 30 13 V8 M18 13 L20 22 L12 40 H36 L28 22 L30 13 M20 22 H28',
  shoe: 'M8 30 V19 Q15 22 19 17 Q26 27 37 28 Q41 29 41 34 H8 Z M8 30 H40',
  accessory: 'M12 20 H36 L39 40 H9 Z M18 24 V15 Q18 8 24 8 Q30 8 30 15 V24',
};

/** Picture of a catalog item. The catalog has no licensed product photos, so a drawing stands in. */
export function CategoryTile({ category, style }: { category: CatalogCategory; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.tile, style]}>
      <Svg width="60%" height="60%" viewBox="0 0 48 48">
        <Circle cx={24} cy={24} r={23} fill={Colors.gold} fillOpacity={0.12} />
        <Path d={PATHS[category]} fill="none" stroke={Colors.black} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: Colors.lightGray, alignItems: 'center', justifyContent: 'center' },
});
