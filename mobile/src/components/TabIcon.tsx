import React from 'react';
import { StyleSheet, View } from 'react-native';

export type TabIconName = 'library' | 'import' | 'settings';

type Props = {
  name: TabIconName;
  color: string;
};

/**
 * 标签栏图标。用 View 画,不引图标库、不用 emoji。
 * 等接入真实设计时可换成 react-native-svg。
 */
export function TabIcon({ name, color }: Props) {
  if (name === 'library') {
    return (
      <View style={styles.box}>
        <View style={styles.grid}>
          {[0, 1, 2, 3].map(i => (
            <View key={i} style={[styles.cell, { backgroundColor: color }]} />
          ))}
        </View>
      </View>
    );
  }

  if (name === 'import') {
    return (
      <View style={styles.box}>
        <View style={[styles.shaft, { backgroundColor: color }]} />
        <View
          style={[
            styles.chevron,
            styles.chevronLeft,
            { backgroundColor: color },
          ]}
        />
        <View
          style={[
            styles.chevron,
            styles.chevronRight,
            { backgroundColor: color },
          ]}
        />
        <View style={[styles.tray, { borderColor: color }]} />
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <View style={styles.sliders}>
        {[0, 1, 2].map(i => (
          <View key={i} style={styles.sliderRow}>
            <View style={[styles.sliderTrack, { backgroundColor: color }]} />
            <View
              style={[
                styles.knob,
                { backgroundColor: color, left: [12, 4, 9][i] },
              ]}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const SIZE = 24;

const styles = StyleSheet.create({
  box: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // library:2 × 2 网格
  grid: {
    width: 20,
    height: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignContent: 'space-between',
  },
  cell: {
    width: 8.5,
    height: 8.5,
    borderRadius: 2.5,
  },

  // import:向下箭头落进托盘
  shaft: {
    position: 'absolute',
    top: 2,
    width: 2,
    height: 11,
    borderRadius: 1,
  },
  chevron: {
    position: 'absolute',
    width: 2,
    height: 7,
    borderRadius: 1,
  },
  chevronLeft: {
    top: 8,
    left: 7.5,
    transform: [{ rotate: '-45deg' }],
  },
  chevronRight: {
    top: 8,
    right: 7.5,
    transform: [{ rotate: '45deg' }],
  },
  tray: {
    position: 'absolute',
    bottom: 2,
    width: 18,
    height: 7,
    borderWidth: 2,
    borderTopWidth: 0,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },

  // settings:三条滑杆
  sliders: {
    width: 20,
    justifyContent: 'space-between',
  },
  sliderRow: {
    height: 6,
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 2,
    borderRadius: 1,
    opacity: 0.55,
  },
  knob: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
