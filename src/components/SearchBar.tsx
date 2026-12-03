import React from 'react';
import { View, TextInput, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { CustomIcon } from './CustomIcon';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  style?: ViewStyle;
  inputStyle?: TextStyle;
}

export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Ara...',
  style,
  inputStyle,
}: SearchBarProps) {
  return (
    <View style={[styles.container, style]}>
      <CustomIcon
        name="magnify"
        size={20}
        color={Colors.onSurfaceVariant}
        style={styles.icon}
      />
      <TextInput
        style={[styles.input, inputStyle]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.outline}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.surfaceContainerHighest,
    height: 42,
    paddingHorizontal: Spacing.md,
    ...Shadow.card,
  },
  icon: {
    marginRight: Spacing.sm,
  },
  input: {
    flex: 1,
    ...Typography.bodyMd,
    fontSize: 13,
    color: Colors.onSurface,
    padding: 0,
    height: '100%',
  },
});
