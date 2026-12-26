import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path } from 'react-native-svg';
import { Colors } from '@/theme/colors';

/** Heights of the bust, waist and hip lines on the dress form, with half the width of the form there. */
const MEASURE_LINES = [
  { y: 112, half: 42 },
  { y: 156, half: 29 },
  { y: 200, half: 46 },
];

/** Welcome artwork: a dress form with measuring lines. Drawn in the app, so it also works offline. */
export function WelcomeHero({ height }: { height: number }) {
  return (
    <View style={[styles.hero, { height }]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 300 320" preserveAspectRatio="xMidYMid meet">
        <Circle cx={150} cy={160} r={132} fill="none" stroke={Colors.gold} strokeOpacity={0.25} />
        <Circle cx={150} cy={160} r={112} fill={Colors.white} fillOpacity={0.05} />
        <G stroke={Colors.gold} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <Line x1={150} y1={236} x2={150} y2={278} />
          <Path d="M122 284 Q150 270 178 284" />
          <Ellipse cx={150} cy={46} rx={12} ry={5} />
          <Path
            d="M139 48 L139 66 Q139 74 124 78 Q106 82 104 96 Q104 112 111 126 Q121 142 121 156 Q120 170 109 184 Q102 198 106 226 Q128 238 150 238 Q172 238 194 226 Q198 198 191 184 Q180 170 179 156 Q179 142 189 126 Q196 112 196 96 Q194 82 176 78 Q161 74 161 66 L161 48"
            fill={Colors.white}
            fillOpacity={0.08}
          />
        </G>
        {MEASURE_LINES.map(({ y, half }) => (
          <G key={y}>
            <Path d={`M${150 - half} ${y} Q150 ${y + 12} ${150 + half} ${y}`} stroke={Colors.ivory} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
            <Line x1={150 + half + 8} y1={y} x2={232} y2={y} stroke={Colors.ivory} strokeOpacity={0.4} />
            <Circle cx={236} cy={y} r={4} fill={Colors.gold} />
          </G>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: Colors.black, paddingVertical: 16 },
});
