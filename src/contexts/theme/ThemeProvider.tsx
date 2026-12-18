import { type ReactNode, useMemo, useState } from 'react'

import { ConfigProvider, theme as antdTheme } from 'antd'
import type { ThemeConfig } from 'antd'

import { ThemeContext } from './ThemeContext'

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [isDarkMode, setIsDarkMode] = useState(false)

  const toggleTheme = () => {
    setIsDarkMode(prev => !prev)
  }

  // Single source for antd's look. Light-mode values mirror the Tailwind tokens in
  // src/styles/globals.css (antd tokens need literal colors, not CSS variables).
  // why: before this, three layers disagreed (colorPrimary #0e4174, Button #125495,
  // antd.css forcing #1976d2 and a 6px radius with !important), so one screen showed
  // four primary blues and three button radii.
  const theme = useMemo<ThemeConfig>(
    () => ({
      token: {
        colorPrimary: '#176bbf', // primary-7 — brand blue, white text 5.3:1
        colorLink: '#176bbf', // primary-7
        colorLinkHover: '#125495', // primary-8
        colorLinkActive: '#0e4174', // primary-9
        colorSuccess: '#16a34a', // success-3
        colorWarning: '#faad14', // warning-3
        colorError: '#dc2626', // danger-6 (error-3)
        colorInfo: '#176bbf', // info-3 = primary-7

        // Surfaces: inputs, cards and popups sit on white; grey is for the page only
        colorBgBase: isDarkMode ? '#171717' : '#ffffff', // neutral-10 / white
        colorBgContainer: isDarkMode ? '#262626' : '#ffffff', // neutral-9 / white
        colorBgElevated: isDarkMode ? '#404040' : '#ffffff', // neutral-8 / white

        // Three text roles: primary, secondary, muted
        colorText: isDarkMode ? '#e5e5e5' : '#171717', // neutral-3 / neutral-10
        colorTextSecondary: isDarkMode ? '#a3a3a3' : '#525252', // neutral-5 / neutral-7
        colorTextTertiary: '#737373', // neutral-6
        colorTextQuaternary: isDarkMode ? '#d4d4d4' : '#a3a3a3', // placeholder only

        // Border colors
        colorBorder: isDarkMode ? '#525252' : '#d4d4d4', // neutral-7 / neutral-4 (controls)
        colorBorderSecondary: isDarkMode ? '#404040' : '#e5e5e5', // neutral-8 / neutral-3 (cards, dividers)

        // Padding và margin
        padding: 16,
        margin: 16,

        // Radius scale: tag 6 · control 8 · card/modal/popup 12
        borderRadius: 8,
        borderRadiusSM: 6,
        borderRadiusLG: 12,
        borderRadiusXS: 4,
        fontFamily: 'Be Vietnam Pro, sans-serif',
      },
      algorithm: isDarkMode ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
      components: {
        Button: {
          defaultShadow: 'none',
          primaryShadow: 'none',
          dangerShadow: 'none',
          fontWeight: 500,
          // large buttons keep the control radius instead of the card radius
          borderRadiusLG: 8,
          defaultColor: isDarkMode ? '#e5e5e5' : '#262626', // neutral-9
          defaultBorderColor: isDarkMode ? '#525252' : '#d4d4d4', // neutral-4
        },
        Input: {
          borderRadiusLG: 8, // large inputs are still controls, not cards
          activeBorderColor: '#176bbf', // primary-7
          hoverBorderColor: '#65a3e1', // primary-4
          activeShadow: '0 0 0 2px rgba(23, 107, 191, 0.12)', // primary-7 @ 12%
        },
        Select: {
          borderRadiusLG: 8, // large selects are still controls, not cards
          activeBorderColor: '#176bbf', // primary-7
          hoverBorderColor: '#65a3e1', // primary-4
          activeOutlineColor: 'rgba(23, 107, 191, 0.12)',
          optionSelectedBg: isDarkMode ? '#404040' : '#e8f1fb', // primary-1
          optionSelectedColor: isDarkMode ? '#e5e5e5' : '#0e4174', // primary-9
          optionSelectedFontWeight: 500,
          optionActiveBg: isDarkMode ? '#525252' : '#f5f5f5', // neutral-2
        },
        Card: {
          colorBorderSecondary: isDarkMode ? '#404040' : '#e5e5e5', // neutral-3
        },
        Menu: {
          itemSelectedColor: '#0e4174', // primary-9
          itemSelectedBg: '#e8f1fb', // primary-1
          itemActiveBg: '#e8f1fb', // primary-1
          itemHoverBg: '#f5f5f5', // neutral-2
        },
        Dropdown: {
          controlItemBgHover: '#f5f5f5', // neutral-2
          paddingBlock: 8,
        },
        Modal: {
          titleFontSize: 18,
          titleColor: isDarkMode ? '#e5e5e5' : '#171717', // neutral-10
        },
        Table: {
          headerBg: isDarkMode ? '#262626' : '#fafafa', // neutral-1
          headerColor: isDarkMode ? '#e5e5e5' : '#171717',
          rowHoverBg: isDarkMode ? '#404040' : '#fafafa', // neutral-1
        },
        Tabs: {
          inkBarColor: '#176bbf', // primary-7
          itemColor: isDarkMode ? '#a3a3a3' : '#525252', // neutral-7
          itemSelectedColor: '#176bbf', // primary-7
          itemHoverColor: '#125495', // primary-8
        },
        Pagination: {
          itemActiveBg: isDarkMode ? '#262626' : '#ffffff',
        },
        Breadcrumb: {
          itemColor: '#737373', // neutral-6
          linkColor: '#737373', // neutral-6
          linkHoverColor: '#176bbf', // primary-7
          lastItemColor: isDarkMode ? '#e5e5e5' : '#262626', // neutral-9
          separatorColor: '#a3a3a3', // neutral-5 (glyph, not text)
        },
        Tag: {
          defaultBg: '#f5f5f5', // neutral-2
          defaultColor: '#525252', // neutral-7
        },
      },
    }),
    [isDarkMode],
  )

  return (
    <ThemeContext.Provider
      value={{
        toggleTheme,
        isDarkMode,
      }}
    >
      <ConfigProvider theme={theme}>{children}</ConfigProvider>
    </ThemeContext.Provider>
  )
}
