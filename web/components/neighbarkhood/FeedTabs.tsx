// web/components/neighbarkhood/FeedTabs.tsx
// The tabs above a filtered Neighbarkhood list.
// Mirrors mobile/components/neighbarkhood/FeedTabs.tsx.

interface Props {
  tabs: { id: string; label: string; count?: number }[];
  selected: string;
  onSelect: (id: string) => void;
}

export default function FeedTabs({ tabs, selected, onSelect }: Props) {
  return (
    <div role="tablist" className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <button
          key={tab.id} type="button" role="tab" aria-selected={selected === tab.id}
          onClick={() => onSelect(tab.id)}
          className={`chip min-h-[44px] flex-auto justify-center gap-1.5 px-3 ${selected === tab.id ? 'chip-active' : ''}`}
        >
          {tab.label}
          {tab.count !== undefined && <span>{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
