import { ChevronDown, Info, MapPin, Search, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  OFFICIAL_MUNICIPALITIES_SEED,
  OFFICIAL_PROVINCES_SEED,
  getProvinceById,
} from '../data/angolaGeography';
import {
  BRANCH_TYPE_LABELS,
  UNIT_TYPE_LABELS,
  type Municipality,
  type Province,
  type Unit,
} from '../types';
import { formatUnitOptionLabel, matchesUnitFilter } from '../utils/unitCode';

export type UnitSyncDisplayStatus = 'Sincronizado' | 'Pendente' | 'Offline';

export function resolveUnitSyncDisplayStatus(
  unit: Unit,
  isOnline: boolean
): UnitSyncDisplayStatus {
  if (unit.syncMeta?.hasPendingWrites || unit.syncMeta?.syncStatus === 'Pendente') {
    return 'Pendente';
  }
  if (!isOnline) {
    return 'Offline';
  }
  return 'Sincronizado';
}

export interface UnitInlinePickerOption {
  value: string;
  label: string;
  unit?: Unit;
}

export interface UnitInlinePickerProps {
  id?: string;
  value: string;
  onChange: (nextUnitId: string) => void;
  units: Unit[];
  allUnits?: Unit[];
  provinces?: readonly Province[];
  municipalities?: readonly Municipality[];
  isOnline?: boolean;
  emptyOption?: { value: string; label: string };
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  formatOptionSubtitle?: (unit: Unit) => string | null;
  className?: string;
}

export interface FloatingBoxStyle {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export interface UnitDetailsMetadata {
  provName: string;
  munName: string;
  branchLabel: string;
  delegacaoLabel: string;
  wgs84Label: string;
  syncStatus: UnitSyncDisplayStatus;
}

export function filterUnitPickerOptions(
  units: readonly Unit[],
  query: string,
  emptyOption?: { value: string; label: string }
): UnitInlinePickerOption[] {
  const q = query.trim();
  const list: UnitInlinePickerOption[] = [];
  if (emptyOption) {
    const emptyMatches = !q || emptyOption.label.toLowerCase().includes(q.toLowerCase());
    if (emptyMatches) {
      list.push({ value: emptyOption.value, label: emptyOption.label });
    }
  }
  for (const u of units) {
    if (!q || matchesUnitFilter(u, q)) {
      list.push({
        value: u.id,
        label: formatUnitOptionLabel(u),
        unit: u,
      });
    }
  }
  return list;
}

export function buildUnitDetailsMetadata(params: {
  unit: Unit;
  referenceUnitMap: ReadonlyMap<string, Unit>;
  provinces: readonly Province[];
  munMap: ReadonlyMap<string, string>;
  isOnline: boolean;
}): UnitDetailsMetadata {
  const { unit, referenceUnitMap, provinces, munMap, isOnline } = params;
  const provName = getProvinceById(unit.provinceId, provinces)?.name ?? unit.provincia;
  const munName = unit.municipalityId
    ? munMap.get(unit.municipalityId) ?? unit.municipalityId
    : 'Nível Provincial / Sem município';
  const branchLabel = unit.branchType ? BRANCH_TYPE_LABELS[unit.branchType] : '—';
  const delegacaoId = unit.delegacaoMunicipalId ?? unit.jurisdictionCommandId ?? null;
  const delegacaoUnit = delegacaoId ? referenceUnitMap.get(delegacaoId) ?? null : null;
  const delegacaoLabel = delegacaoUnit
    ? formatUnitOptionLabel(delegacaoUnit)
    : delegacaoId
      ? delegacaoId
      : unit.tipoUnidade === 'COMANDO_MUNICIPAL'
        ? 'Própria Delegação Municipal'
        : '—';
  const wgs84Label = unit.coordenadas
    ? `${unit.coordenadas.latitude.toFixed(5)}, ${unit.coordenadas.longitude.toFixed(5)} (${
        unit.coordenadas.verification === 'VERIFIED' ? 'Verificado' : 'Provisório'
      })`
    : 'Sem coordenadas WGS84';
  const syncStatus = resolveUnitSyncDisplayStatus(unit, isOnline);

  return {
    provName,
    munName,
    branchLabel,
    delegacaoLabel,
    wgs84Label,
    syncStatus,
  };
}

export function computeFloatingBoxPosition(params: {
  anchor: { top: number; bottom: number; left: number; right: number; width: number };
  viewport: { width: number; height: number };
  desiredWidth: number;
  measuredHeight: number;
  minFlipSpace?: number;
  maxAllowedHeight?: number;
  alignRight?: boolean;
  gap?: number;
}): FloatingBoxStyle {
  const margin = 8;
  const gap = params.gap ?? 6;
  const minFlipSpace = params.minFlipSpace ?? params.measuredHeight + gap;
  const maxAllowedHeight = params.maxAllowedHeight ?? 360;

  const width = Math.min(params.desiredWidth, Math.max(180, params.viewport.width - margin * 2));
  const rawLeft = params.alignRight ? params.anchor.right - width : params.anchor.left;
  const left = Math.max(margin, Math.min(rawLeft, params.viewport.width - width - margin));

  const spaceBelow = params.viewport.height - params.anchor.bottom - margin;
  const spaceAbove = params.anchor.top - margin;
  const placeTop = spaceBelow < minFlipSpace && spaceAbove > spaceBelow;
  const available = placeTop ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(120, Math.min(maxAllowedHeight, available));
  const top = placeTop
    ? Math.max(margin, params.anchor.top - Math.min(params.measuredHeight, maxHeight) - gap)
    : params.anchor.bottom + gap;

  return {
    top,
    left,
    width,
    maxHeight,
    placement: placeTop ? 'top' : 'bottom',
  };
}

export function UnitInlinePicker({
  id,
  value,
  onChange,
  units,
  allUnits,
  provinces,
  municipalities,
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true,
  emptyOption,
  placeholder = 'Pesquisar código ou nome da unidade...',
  ariaLabel = 'Unidade Orgânica',
  disabled = false,
  required = false,
  formatOptionSubtitle,
  className = '',
}: UnitInlinePickerProps) {
  const generatedId = useId();
  const inputId = id ?? `unit-picker-input-${generatedId}`;
  const listboxId = `unit-picker-listbox-${generatedId}`;
  const popoverId = `unit-picker-details-${generatedId}`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputWrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const detailsBtnRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const [listboxStyle, setListboxStyle] = useState<FloatingBoxStyle>({
    top: 0,
    left: 0,
    width: 280,
    maxHeight: 240,
    placement: 'bottom',
  });
  const [popoverStyle, setPopoverStyle] = useState<FloatingBoxStyle>({
    top: 0,
    left: 0,
    width: 340,
    maxHeight: 320,
    placement: 'bottom',
  });

  const referenceUnits = useMemo(() => allUnits ?? units, [allUnits, units]);
  const referenceUnitMap = useMemo(
    () => new Map(referenceUnits.map((u) => [u.id, u])),
    [referenceUnits]
  );
  const optionUnitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const selectedUnit = useMemo(
    () => optionUnitMap.get(value) ?? referenceUnitMap.get(value) ?? null,
    [optionUnitMap, referenceUnitMap, value]
  );

  const munMap = useMemo(() => {
    const source =
      municipalities && municipalities.length > 0
        ? municipalities
        : OFFICIAL_MUNICIPALITIES_SEED;
    return new Map(source.map((m) => [m.id, m.name]));
  }, [municipalities]);

  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );

  const filteredOptions = useMemo<UnitInlinePickerOption[]>(
    () => filterUnitPickerOptions(units, query, emptyOption),
    [emptyOption, query, units]
  );

  const displayLabel = useMemo(() => {
    if (selectedUnit) return formatUnitOptionLabel(selectedUnit);
    if (emptyOption && value === emptyOption.value) return emptyOption.label;
    return '';
  }, [emptyOption, selectedUnit, value]);

  const effectiveHighlightedIndex = useMemo(() => {
    if (filteredOptions.length === 0) return -1;
    if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
      return highlightedIndex;
    }
    return 0;
  }, [filteredOptions.length, highlightedIndex]);

  const syncIndexToSelection = useCallback(() => {
    const idx = filteredOptions.findIndex((o) => o.value === value);
    setHighlightedIndex(idx >= 0 ? idx : 0);
  }, [filteredOptions, value]);

  const repositionListbox = useCallback(() => {
    if (!inputWrapRef.current || typeof window === 'undefined') return;
    const rect = inputWrapRef.current.getBoundingClientRect();
    const measuredHeight = listboxRef.current?.offsetHeight || 220;
    setListboxStyle(
      computeFloatingBoxPosition({
        anchor: rect,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        desiredWidth: Math.max(rect.width, 260),
        measuredHeight,
        minFlipSpace: Math.min(180, measuredHeight),
        maxAllowedHeight: 260,
        alignRight: false,
        gap: 4,
      })
    );
  }, []);

  const repositionPopover = useCallback(() => {
    if (!detailsBtnRef.current || typeof window === 'undefined') return;
    const anchor = detailsBtnRef.current.getBoundingClientRect();
    const measuredHeight = popoverRef.current?.offsetHeight || 260;
    setPopoverStyle(
      computeFloatingBoxPosition({
        anchor,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        desiredWidth: 360,
        measuredHeight,
        minFlipSpace: measuredHeight + 6,
        maxAllowedHeight: 360,
        alignRight: true,
        gap: 6,
      })
    );
  }, []);

  useLayoutEffect(() => {
    if (!dropdownOpen) return;
    repositionListbox();
  }, [dropdownOpen, filteredOptions.length, repositionListbox]);

  useLayoutEffect(() => {
    if (!detailsOpen) return;
    repositionPopover();
  }, [detailsOpen, selectedUnit, repositionPopover]);

  useEffect(() => {
    if (!dropdownOpen && !detailsOpen) return;
    const handleViewportChange = () => {
      if (dropdownOpen) repositionListbox();
      if (detailsOpen) repositionPopover();
    };
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [detailsOpen, dropdownOpen, repositionListbox, repositionPopover]);

  useEffect(() => {
    if (!dropdownOpen && !detailsOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inContainer = containerRef.current?.contains(target);
      const inListbox = listboxRef.current?.contains(target);
      const inPopover = popoverRef.current?.contains(target);
      if (inContainer || inListbox || inPopover) return;
      setDropdownOpen(false);
      setQuery('');
      setDetailsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [detailsOpen, dropdownOpen]);

  useEffect(() => {
    if (!detailsOpen) return;
    const handleDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDetailsOpen(false);
        requestAnimationFrame(() => {
          detailsBtnRef.current?.focus();
        });
      }
    };
    document.addEventListener('keydown', handleDocKey, true);
    return () => {
      document.removeEventListener('keydown', handleDocKey, true);
    };
  }, [detailsOpen]);

  useEffect(() => {
    if (!selectedUnit && detailsOpen) {
      setDetailsOpen(false);
    }
  }, [detailsOpen, selectedUnit]);

  const commitSelection = (opt: UnitInlinePickerOption) => {
    onChange(opt.value);
    setDropdownOpen(false);
    setQuery('');
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        syncIndexToSelection();
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        syncIndexToSelection();
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) =>
          prev <= 0 ? filteredOptions.length - 1 : prev - 1
        );
      }
      return;
    }
    if (e.key === 'Home' && dropdownOpen && filteredOptions.length > 0) {
      e.preventDefault();
      setHighlightedIndex(0);
      return;
    }
    if (e.key === 'End' && dropdownOpen && filteredOptions.length > 0) {
      e.preventDefault();
      setHighlightedIndex(filteredOptions.length - 1);
      return;
    }
    if (e.key === 'Enter' && dropdownOpen) {
      e.preventDefault();
      const target = filteredOptions[effectiveHighlightedIndex];
      if (target) {
        commitSelection(target);
      }
      return;
    }
    if (e.key === 'Escape' && dropdownOpen) {
      e.preventDefault();
      e.stopPropagation();
      setDropdownOpen(false);
      setQuery('');
      return;
    }
    if (e.key === 'Tab' && dropdownOpen) {
      setDropdownOpen(false);
      setQuery('');
    }
  };

  const closeDetailsPopover = (restoreFocus: boolean) => {
    setDetailsOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        detailsBtnRef.current?.focus();
      });
    }
  };

  const activeDescendantId =
    dropdownOpen && effectiveHighlightedIndex >= 0
      ? `${listboxId}-opt-${effectiveHighlightedIndex}`
      : undefined;

  const detailsMeta = useMemo(() => {
    if (!selectedUnit) return null;
    return buildUnitDetailsMetadata({
      unit: selectedUnit,
      referenceUnitMap,
      provinces: sourceProvinces,
      munMap,
      isOnline,
    });
  }, [isOnline, munMap, referenceUnitMap, selectedUnit, sourceProvinces]);

  const portalRoot = typeof document !== 'undefined' ? document.body : null;

  return (
    <div ref={containerRef} className={`flex items-center gap-1.5 min-w-0 w-full ${className}`}>
      <div ref={inputWrapRef} className="relative flex-1 min-w-0">
        {dropdownOpen ? (
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
        ) : null}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={dropdownOpen}
          aria-controls={dropdownOpen ? listboxId : undefined}
          aria-activedescendant={activeDescendantId}
          autoComplete="off"
          required={required}
          disabled={disabled}
          value={dropdownOpen ? query : displayLabel}
          placeholder={dropdownOpen && displayLabel ? displayLabel : placeholder}
          onFocus={() => {
            if (disabled) return;
            setDropdownOpen(true);
            setDetailsOpen(false);
            syncIndexToSelection();
          }}
          onClick={() => {
            if (disabled) return;
            if (!dropdownOpen) {
              setDropdownOpen(true);
              setDetailsOpen(false);
              syncIndexToSelection();
            }
          }}
          onChange={(e) => {
            if (disabled) return;
            if (!dropdownOpen) setDropdownOpen(true);
            setDetailsOpen(false);
            setQuery(e.target.value);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          className={`w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pr-9 text-sm text-[#13233D] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B] disabled:bg-slate-50 disabled:text-slate-600 truncate ${
            dropdownOpen ? 'pl-9' : 'pl-3'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={dropdownOpen ? 'Fechar lista de unidades' : 'Abrir lista de unidades'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (disabled) return;
            if (dropdownOpen) {
              setDropdownOpen(false);
              setQuery('');
            } else {
              setDropdownOpen(true);
              setDetailsOpen(false);
              syncIndexToSelection();
              inputRef.current?.focus();
            }
          }}
          className="absolute right-0 top-0 h-full min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 disabled:opacity-40"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      <button
        ref={detailsBtnRef}
        type="button"
        disabled={!selectedUnit}
        aria-haspopup="dialog"
        aria-expanded={detailsOpen}
        aria-controls={detailsOpen ? popoverId : undefined}
        onClick={() => {
          if (!selectedUnit) return;
          setDropdownOpen(false);
          setQuery('');
          setDetailsOpen((prev) => !prev);
        }}
        className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#13233D] inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-45 disabled:pointer-events-none"
      >
        <Info className="h-4 w-4 text-[#13294B] shrink-0" aria-hidden="true" />
        <span>Detalhes</span>
      </button>

      {portalRoot &&
        dropdownOpen &&
        createPortal(
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: listboxStyle.top,
              left: listboxStyle.left,
              width: listboxStyle.width,
              maxHeight: listboxStyle.maxHeight,
              zIndex: 90,
            }}
            className="rounded-lg border border-slate-300 bg-white shadow-lg overflow-y-auto py-1"
          >
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-3 text-xs text-slate-500">
                Nenhuma unidade correspondente no escopo local.
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isHighlighted = idx === effectiveHighlightedIndex;
                const isSelected = opt.value === value;
                const subtitle = opt.unit && formatOptionSubtitle ? formatOptionSubtitle(opt.unit) : null;
                return (
                  <div
                    key={opt.value || '__empty__'}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => commitSelection(opt)}
                    className={`min-h-[44px] px-3 py-2 cursor-pointer flex items-center justify-between gap-2 text-xs transition-colors ${
                      isHighlighted
                        ? 'bg-[#13294B] text-white'
                        : isSelected
                          ? 'bg-slate-100 text-[#13233D] font-semibold'
                          : 'text-[#1E293B] hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{opt.label}</div>
                      {subtitle && (
                        <div
                          className={`truncate text-[11px] ${
                            isHighlighted ? 'text-slate-200' : 'text-slate-500'
                          }`}
                        >
                          {subtitle}
                        </div>
                      )}
                    </div>
                    {opt.unit && (
                      <span
                        className={`text-[10px] font-mono shrink-0 ${
                          isHighlighted ? 'text-slate-200' : 'text-slate-400'
                        }`}
                      >
                        {opt.unit.provincia}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>,
          portalRoot
        )}

      {portalRoot &&
        detailsOpen &&
        selectedUnit &&
        detailsMeta &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-modal="false"
            aria-label={`Detalhes de ${formatUnitOptionLabel(selectedUnit)}`}
            style={{
              position: 'fixed',
              top: popoverStyle.top,
              left: popoverStyle.left,
              width: popoverStyle.width,
              maxHeight: popoverStyle.maxHeight,
              zIndex: 95,
            }}
            className="rounded-xl border border-slate-300 bg-white shadow-xl overflow-y-auto p-3.5 text-xs text-[#1E293B]"
          >
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div className="min-w-0">
                <div className="font-bold text-[#13233D] break-words">
                  {formatUnitOptionLabel(selectedUnit)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {UNIT_TYPE_LABELS[selectedUnit.tipoUnidade]}
                </div>
              </div>
              <button
                type="button"
                aria-label="Fechar detalhes"
                onClick={() => closeDetailsPopover(true)}
                className="min-h-[44px] min-w-[44px] -mt-1.5 -mr-1.5 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#13233D] shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <dl className="mt-2.5 space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Província</dt>
                <dd className="font-medium text-[#13233D] text-right truncate">
                  {detailsMeta.provName}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Município</dt>
                <dd className="font-medium text-[#13233D] text-right truncate">
                  {detailsMeta.munName}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Ramo (branchType)</dt>
                <dd className="font-medium text-[#13233D] text-right truncate">
                  {detailsMeta.branchLabel}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Delegação Municipal</dt>
                <dd className="font-medium text-[#13233D] text-right truncate">
                  {detailsMeta.delegacaoLabel}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                <dt className="text-slate-500 shrink-0 inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>WGS84</span>
                </dt>
                <dd className="font-mono text-[11px] text-[#13233D] text-right truncate">
                  {detailsMeta.wgs84Label}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                <dt className="text-slate-500 shrink-0">Estado</dt>
                <dd>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      detailsMeta.syncStatus === 'Sincronizado'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : detailsMeta.syncStatus === 'Pendente'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-slate-300 bg-slate-100 text-slate-700'
                    }`}
                  >
                    {detailsMeta.syncStatus}
                  </span>
                </dd>
              </div>
            </dl>
          </div>,
          portalRoot
        )}
    </div>
  );
}
