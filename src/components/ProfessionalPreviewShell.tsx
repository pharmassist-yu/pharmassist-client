import { type ReactNode, useSyncExternalStore } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfessionalPreviewBanner } from '@/components/ProfessionalPreviewBanner';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';

export const PREVIEW_DESKTOP_BREAKPOINT = 768;
export const PREVIEW_COMPACT_SIDEBAR_BREAKPOINT = 900;
export const PREVIEW_SIDEBAR_WIDTH_COMPACT = 200;
export const PREVIEW_SIDEBAR_WIDTH_EXPANDED = 248;

export function getPreviewSidebarWidth(windowWidth: number): number {
  if (windowWidth < PREVIEW_DESKTOP_BREAKPOINT) {
    return 0;
  }
  return windowWidth < PREVIEW_COMPACT_SIDEBAR_BREAKPOINT
    ? PREVIEW_SIDEBAR_WIDTH_COMPACT
    : PREVIEW_SIDEBAR_WIDTH_EXPANDED;
}

const emptySubscribe = () => () => {};

export function usePreviewIsDesktop(): boolean {
  const { width } = useWindowDimensions();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  return isHydrated && width >= PREVIEW_DESKTOP_BREAKPOINT;
}

interface ProfessionalPreviewShellProps {
  children: ReactNode;
}

export function ProfessionalPreviewShell({ children }: ProfessionalPreviewShellProps) {
  const isDesktop = usePreviewIsDesktop();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  const sidebarWidth = getPreviewSidebarWidth(width);
  const isCompactSidebar = sidebarWidth === PREVIEW_SIDEBAR_WIDTH_COMPACT;
  const isOnSearchIndex = pathname === '/professional-preview';

  const handleGoToSearch = () => {
    if (isOnSearchIndex) {
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/professional-preview');
    }
  };

  const handleExitPreview = () => {
    if (router.canDismiss()) {
      router.dismissAll();
    }
    router.replace('/welcome');
  };

  if (isDesktop) {
    return (
      <View style={styles.desktopContainer}>
        <View
          style={[
            styles.sidebar,
            {
              width: sidebarWidth,
              paddingHorizontal: isCompactSidebar ? 12 : 16,
              paddingTop: Math.max(insets.top, 24),
            },
          ]}
        >
          <View style={styles.brandGroup}>
            <Text style={styles.brand}>PharmAssist</Text>
            <View style={styles.roleBadge}>
              <Ionicons name="medkit-outline" size={14} color={Colors.primary} />
              <Text style={styles.roleBadgeText} numberOfLines={1}>
                Sağlık Profesyoneli
              </Text>
            </View>
          </View>

          <View style={styles.sidebarNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hasta Arama"
              onPress={handleGoToSearch}
              style={({ pressed }) => [
                styles.sidebarItem,
                isCompactSidebar && styles.sidebarItemCompact,
                styles.sidebarItemActive,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="people" size={20} color={Colors.primary} />
              <Text style={[styles.sidebarItemText, styles.sidebarItemTextActive]}>
                Hasta Arama
              </Text>
            </Pressable>
          </View>

          <View style={[styles.sidebarFooter, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Önizlemeden Çık"
              onPress={handleExitPreview}
              style={({ pressed }) => [
                styles.sidebarItem,
                isCompactSidebar && styles.sidebarItemCompact,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="log-out-outline" size={20} color={Colors.danger} />
              <Text style={styles.exitText}>Önizlemeden Çık</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.mainColumn}>
          <ProfessionalPreviewBanner />
          <View style={styles.content}>{children}</View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.mobileContainer}>
      <View style={[styles.mobileTopBar, { paddingTop: Math.max(insets.top, 12) }]}>
        <Text style={styles.brand}>PharmAssist</Text>
        <View style={styles.mobileRolePill}>
          <Text style={styles.mobileRolePillText}>Profesyonel</Text>
        </View>
      </View>

      <ProfessionalPreviewBanner />

      <View style={styles.content}>{children}</View>

      <View style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hasta Arama"
          onPress={handleGoToSearch}
          style={({ pressed }) => [
            styles.bottomNavItem,
            styles.bottomNavItemActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="people" size={22} color={Colors.primary} />
          <Text style={[styles.bottomNavLabel, styles.bottomNavLabelActive]}>Hasta Arama</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Önizlemeden Çık"
          onPress={handleExitPreview}
          style={({ pressed }) => [styles.bottomNavItem, pressed && styles.pressed]}
        >
          <Ionicons name="log-out-outline" size={22} color={Colors.danger} />
          <Text style={styles.bottomNavExitLabel}>Önizlemeden Çık</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  desktopContainer: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: Colors.background,
  },
  sidebar: {
    backgroundColor: Colors.surface,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  brandGroup: {
    gap: 10,
  },
  brand: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.primary,
    paddingHorizontal: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginLeft: 8,
    maxWidth: '100%',
  },
  roleBadgeText: {
    flexShrink: 1,
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  sidebarNav: {
    marginTop: 24,
    gap: 6,
    flex: 1,
  },
  sidebarFooter: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 12,
    gap: 6,
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  sidebarItemCompact: {
    gap: 10,
    paddingHorizontal: 10,
  },
  sidebarItemActive: {
    backgroundColor: Colors.primarySoft,
  },
  sidebarItemText: {
    flexShrink: 1,
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  sidebarItemTextActive: {
    color: Colors.primary,
    fontWeight: '600',
  },
  exitText: {
    flexShrink: 1,
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.danger,
  },
  mainColumn: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  mobileContainer: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  mobileTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  mobileRolePill: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  mobileRolePillText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  content: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 12,
  },
  bottomNavItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    gap: 4,
  },
  bottomNavItemActive: {
    backgroundColor: Colors.primarySoft,
  },
  bottomNavLabel: {
    fontSize: FontSizes.xs,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  bottomNavLabelActive: {
    color: Colors.primary,
    fontWeight: '600',
  },
  bottomNavExitLabel: {
    fontSize: FontSizes.xs,
    fontWeight: '500',
    color: Colors.danger,
  },
  pressed: {
    opacity: 0.75,
  },
});
