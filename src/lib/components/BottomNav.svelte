<script lang="ts" module>
  export type Tab = 'log' | 'history' | 'settings';
</script>

<script lang="ts">
  let {
    active = $bindable(),
    onreselect,
  }: {
    active: Tab;
    /** Called when the already active tab is tapped again. */
    onreselect?: (tab: Tab) => void;
  } = $props();

  function select(tab: Tab) {
    if (tab === active) onreselect?.(tab);
    else active = tab;
  }

  // Icon paths: Material Icons (Apache License 2.0).
  const tabs: { id: Tab; label: string; icon: string }[] = [
    {
      id: 'log',
      label: 'Erfassen',
      icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
    },
    {
      id: 'history',
      label: 'Verlauf',
      icon: 'M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
    },
    {
      id: 'settings',
      label: 'Einstellungen',
      icon: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
    },
  ];
</script>

<nav aria-label="Hauptnavigation">
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      class:active={active === tab.id}
      aria-current={active === tab.id ? 'page' : undefined}
      onclick={() => select(tab.id)}
    >
      <span class="indicator">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={tab.icon} /></svg>
      </span>
      <span class="label">{tab.label}</span>
    </button>
  {/each}
</nav>

<style>
  nav {
    position: fixed;
    inset: auto 0 0 0;
    display: flex;
    gap: var(--space-2);
    height: calc(var(--nav-height) + env(safe-area-inset-bottom));
    padding: var(--space-2) var(--space-2) calc(var(--space-2) + env(safe-area-inset-bottom));
    background: var(--color-surface-container);
  }

  button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-height: var(--touch-target);
    border: none;
    border-radius: var(--radius-l);
    background: none;
    color: var(--color-on-surface-variant);
    cursor: pointer;
    transition: background-color 150ms ease;
  }

  .indicator {
    display: grid;
    place-items: center;
  }

  svg {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }

  .label {
    font-size: 0.75rem;
    font-weight: 500;
  }

  /* The whole button is highlighted, not just a pill behind the icon. */
  .active {
    background: var(--color-secondary-container);
    color: var(--color-on-secondary-container);
  }
</style>
