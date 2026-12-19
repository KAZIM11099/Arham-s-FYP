import Icon from './Icon'
import { useTheme } from '../context/useTheme'

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const nextTheme = theme === 'light' ? 'dark' : 'light'

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${nextTheme} theme`}
      aria-pressed={theme === 'dark'}
      title={`Switch to ${nextTheme} theme`}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        <Icon name={theme === 'light' ? 'moon' : 'sun'} size={19} />
      </span>
      <span className="visually-hidden">Switch to {nextTheme} theme</span>
    </button>
  )
}

export default ThemeToggle
