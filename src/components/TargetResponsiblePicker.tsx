import { ChevronDown, Search, X } from 'lucide-react';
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
import type { MovementType, Personnel, Unit } from '../types';
import { REDACTED_ID, getPersonnelOperationalCodename } from '../utils/masking';
import { resolveResultingAssetStatus } from '../utils/permissions';
import { normalizeUnitCode } from '../utils/unitCode';
import { computeFloatingBoxPosition, type FloatingBoxStyle } from './UnitInlinePicker';

export interface ResponsibleLookupOption {
  id: string;
  codename: string;
  displayLabel: string;
  secondaryLabel: string;
  unitCode: string | null;
  unitName: string | null;
  // Quando canViewPii === false, civilName, numeroMatricula e cargo permanecem estritamente indefinidos.
  civilName?: string;
  numeroMatricula?: string;
  cargo?: string;
  searchFold: string;
}

export interface TargetResponsibleSelection {
  value: string;
  personId: string | null;
}

export interface ResolvedTargetResponsiblePayload {
  responsavelRecebedorId: string | null;
  responsavelRecebedorNome: string;
  responsavelRecebedorCargo: string;
}

function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function buildBlockedUnitIdentifiers(units: readonly Unit[]): Set<string> {
  const blocked = new Set<string>();
  for (const u of units) {
    if (u.id) blocked.add(u.id.trim().toUpperCase());
    if (u.unitCode) blocked.add(normalizeUnitCode(u.unitCode));
    if (u.codigo) blocked.add(u.codigo.trim().toUpperCase());
  }
  return blocked;
}

export function buildResponsibleLookupOptions(
  personnel: readonly Personnel[],
  units: readonly Unit[],
  canViewPii: boolean
): ResponsibleLookupOption[] {
  const unitMap = new Map(units.map((u) => [u.id, u]));

  return personnel
    .filter((p) => p.estado === 'Ativo')
    .map((p) => {
      const unit = unitMap.get(p.unidadeId) ?? null;
      const unitCode = unit?.unitCode ? normalizeUnitCode(unit.unitCode) : null;
      const unitName = unit?.nome ?? null;
      const codename = getPersonnelOperationalCodename(p.id);

      if (!canViewPii) {
        const displayLabel = unitCode ? `${codename} · [${unitCode}]` : codename;
        const secondaryLabel = unitName
          ? `${unitCode ? `[${unitCode}] — ` : ''}${unitName}`
          : 'Agente Operacional (Sigilo)';
        return {
          id: p.id,
          codename,
          displayLabel,
          secondaryLabel,
          unitCode,
          unitName,
          searchFold: foldSearchText(`${codename} ${p.id} ${unitCode ?? ''} ${unitName ?? ''}`),
        };
      }

      const hasMatricula = Boolean(p.numeroMatricula && p.numeroMatricula !== REDACTED_ID);
      const hasCargo = Boolean(p.cargo && p.cargo !== REDACTED_ID);
      const displayLabel = hasMatricula
        ? `${p.nomeCompleto} (${p.numeroMatricula})`
        : p.nomeCompleto;
      const secondaryParts = [
        hasCargo ? p.cargo : null,
        unitCode ? `[${unitCode}]` : unitName,
      ].filter(Boolean);

      return {
        id: p.id,
        codename,
        displayLabel,
        secondaryLabel: secondaryParts.join(' · ') || codename,
        unitCode,
        unitName,
        civilName: p.nomeCompleto,
        numeroMatricula: hasMatricula ? p.numeroMatricula : undefined,
        cargo: hasCargo ? p.cargo : undefined,
        searchFold: foldSearchText(
          `${p.nomeCompleto} ${hasMatricula ? p.numeroMatricula : ''} ${
            hasCargo ? p.cargo : ''
          } ${codename} ${p.id} ${unitCode ?? ''} ${unitName ?? ''}`
        ),
      };
    });
}

export function filterResponsibleLookupOptions(
  options: readonly ResponsibleLookupOption[],
  query: string
): ResponsibleLookupOption[] {
  const folded = foldSearchText(query);
  if (!folded) return [...options];
  return options.filter((opt) => opt.searchFold.includes(folded));
}

export function resolveTargetResponsiblePayload(params: {
  targetValue: string;
  selectedPersonId: string | null;
  personnel: readonly Personnel[];
  units: readonly Unit[];
  canViewPii: boolean;
  movementType?: MovementType;
}): ResolvedTargetResponsiblePayload {
  const { targetValue, selectedPersonId, personnel, units, canViewPii, movementType } = params;
  const blockedUnitIds = buildBlockedUnitIdentifiers(units);
  const activePersonnel = personnel.filter((p) => p.estado === 'Ativo');

  const resultingStatus = movementType ? resolveResultingAssetStatus(movementType) : null;
  if (resultingStatus === 'Em Arrecadação') {
    return {
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Arrecadação',
      responsavelRecebedorCargo: '',
    };
  }
  if (resultingStatus === 'Abatido') {
    return {
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Abatido',
      responsavelRecebedorCargo: '',
    };
  }

  const trimmed = targetValue.trim();
  const upperTrimmed = trimmed.toUpperCase();
  const foldedTrimmed = foldSearchText(trimmed);

  // Separação semântica estrita: nunca atribuir unitCode/unitId a responsavelRecebedorId
  const safeSelectedId =
    selectedPersonId && !blockedUnitIds.has(selectedPersonId.trim().toUpperCase())
      ? selectedPersonId
      : null;

  let matched: Personnel | null =
    (safeSelectedId ? activePersonnel.find((p) => p.id === safeSelectedId) : null) ?? null;

  if (!matched && trimmed && !blockedUnitIds.has(upperTrimmed)) {
    const unitMap = new Map(units.map((u) => [u.id, u]));
    matched =
      activePersonnel.find((p) => {
        const codename = getPersonnelOperationalCodename(p.id);
        const unit = unitMap.get(p.unidadeId);
        const unitCode = unit?.unitCode ? normalizeUnitCode(unit.unitCode) : null;
        const codenameWithUnit = unitCode ? `${codename} · [${unitCode}]` : codename;

        if (
          p.id.toLowerCase() === foldedTrimmed ||
          foldSearchText(codename) === foldedTrimmed ||
          foldSearchText(codenameWithUnit) === foldedTrimmed
        ) {
          return true;
        }

        if (!canViewPii) {
          return false;
        }

        const withMatricula =
          p.numeroMatricula && p.numeroMatricula !== REDACTED_ID
            ? `${p.nomeCompleto} (${p.numeroMatricula})`
            : p.nomeCompleto;

        return (
          foldSearchText(p.nomeCompleto) === foldedTrimmed ||
          (p.numeroMatricula !== REDACTED_ID &&
            foldSearchText(p.numeroMatricula) === foldedTrimmed) ||
          foldSearchText(withMatricula) === foldedTrimmed
        );
      }) ?? null;
  }

  if (matched) {
    const codename = getPersonnelOperationalCodename(matched.id);
    if (!canViewPii) {
      return {
        responsavelRecebedorId: matched.id,
        responsavelRecebedorNome: codename,
        responsavelRecebedorCargo: '',
      };
    }
    return {
      responsavelRecebedorId: matched.id,
      responsavelRecebedorNome: matched.nomeCompleto,
      responsavelRecebedorCargo: matched.cargo === REDACTED_ID ? '' : matched.cargo,
    };
  }

  if (!canViewPii) {
    return {
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (OP-Sigilo)',
      responsavelRecebedorCargo: '',
    };
  }

  return {
    responsavelRecebedorId: null,
    responsavelRecebedorNome: trimmed,
    responsavelRecebedorCargo: '',
  };
}

export interface TargetResponsiblePickerProps {
  id?: string;
  value: string;
  selectedPersonId: string | null;
  onChange: (next: TargetResponsibleSelection) => void;
  personnel: readonly Personnel[];
  units: readonly Unit[];
  canViewPii: boolean;
  movementType?: MovementType;
  disabled?: boolean;
  className?: string;
}

export function TargetResponsiblePicker({
  id,
  value,
  selectedPersonId,
  onChange,
  personnel,
  units,
  canViewPii,
  movementType,
  disabled = false,
  className = '',
}: TargetResponsiblePickerProps) {
  const generatedId = useId();
  const inputId = id ?? `target-resp-input-${generatedId}`;
  const listboxId = `target-resp-listbox-${generatedId}`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [listboxStyle, setListboxStyle] = useState<FloatingBoxStyle>({
    top: 0,
    left: 0,
    width: 280,
    maxHeight: 240,
    placement: 'bottom',
  });

  const options = useMemo(
    () => buildResponsibleLookupOptions(personnel, units, canViewPii),
    [canViewPii, personnel, units]
  );

  const selectedOption = useMemo(
    () => (selectedPersonId ? options.find((o) => o.id === selectedPersonId) ?? null : null),
    [options, selectedPersonId]
  );

  const activeFilterText = canViewPii ? (dropdownOpen ? searchQuery : value) : searchQuery;

  const filteredOptions = useMemo(
    () => filterResponsibleLookupOptions(options, dropdownOpen ? activeFilterText : ''),
    [activeFilterText, dropdownOpen, options]
  );

  const displayValue = useMemo(() => {
    if (!canViewPii) {
      if (dropdownOpen) return searchQuery;
      if (selectedOption) return selectedOption.codename;
      if (value.startsWith('OP-')) return value;
      return '';
    }
    if (dropdownOpen) return searchQuery;
    if (selectedOption) return selectedOption.civilName ?? selectedOption.codename;
    return value;
  }, [canViewPii, dropdownOpen, searchQuery, selectedOption, value]);

  const effectiveHighlightedIndex = useMemo(() => {
    if (filteredOptions.length === 0) return -1;
    if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
      return highlightedIndex;
    }
    return 0;
  }, [filteredOptions.length, highlightedIndex]);

  const repositionListbox = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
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

  useLayoutEffect(() => {
    if (!dropdownOpen) return;
    repositionListbox();
  }, [dropdownOpen, filteredOptions.length, repositionListbox]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleViewportChange = () => repositionListbox();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [dropdownOpen, repositionListbox]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target) || listboxRef.current?.contains(target)) return;
      setDropdownOpen(false);
      setSearchQuery('');
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [dropdownOpen]);

  const commitOption = (opt: ResponsibleLookupOption) => {
    onChange({
      value: canViewPii ? opt.civilName ?? opt.codename : opt.codename,
      personId: opt.id,
    });
    setDropdownOpen(false);
    setSearchQuery('');
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const openDropdown = () => {
    if (disabled) return;
    setDropdownOpen(true);
    setSearchQuery(canViewPii ? value : '');
    const idx = selectedPersonId ? options.findIndex((o) => o.id === selectedPersonId) : 0;
    setHighlightedIndex(idx >= 0 ? idx : 0);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!dropdownOpen) {
        openDropdown();
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!dropdownOpen) {
        openDropdown();
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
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
      const target = filteredOptions[effectiveHighlightedIndex];
      if (target) {
        e.preventDefault();
        commitOption(target);
      }
      return;
    }
    if (e.key === 'Escape' && dropdownOpen) {
      e.preventDefault();
      e.stopPropagation();
      setDropdownOpen(false);
      setSearchQuery('');
      return;
    }
    if (e.key === 'Tab' && dropdownOpen) {
      setDropdownOpen(false);
      setSearchQuery('');
    }
  };

  const placeholder = !canViewPii
    ? movementType === 'Entrada' || movementType === 'Devolução'
      ? 'Arrecadação ou OP-...'
      : 'Pesquisar codinome OP-...'
    : movementType === 'Entrada' || movementType === 'Devolução'
      ? 'Arrecadação / Guia ou NIP'
      : 'Pesquisar NIP, nome ou OP-...';

  const activeDescendantId =
    dropdownOpen && effectiveHighlightedIndex >= 0
      ? `${listboxId}-opt-${effectiveHighlightedIndex}`
      : undefined;

  const portalRoot = typeof document !== 'undefined' ? document.body : null;
  const hasValue = Boolean(selectedPersonId || (canViewPii ? value : value.startsWith('OP-')));

  return (
    <div
      ref={containerRef}
      data-pii-mode={canViewPii ? 'authorized' : 'pseudonymized'}
      className={`relative w-full min-w-0 ${className}`}
    >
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
        aria-label="Destino / Responsável"
        aria-autocomplete="list"
        aria-expanded={dropdownOpen}
        aria-controls={dropdownOpen ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        autoComplete="off"
        disabled={disabled}
        value={displayValue}
        placeholder={placeholder}
        onFocus={openDropdown}
        onClick={() => {
          if (!dropdownOpen) openDropdown();
        }}
        onChange={(e) => {
          if (disabled) return;
          const nextText = e.target.value;
          if (!dropdownOpen) setDropdownOpen(true);
          setSearchQuery(nextText);
          setHighlightedIndex(0);
          if (canViewPii) {
            onChange({ value: nextText, personId: null });
          } else {
            onChange({ value: '', personId: null });
          }
        }}
        onKeyDown={handleKeyDown}
        className={`w-full min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:border-[#13294B] disabled:bg-slate-50 truncate ${
          dropdownOpen ? 'pl-9' : 'pl-3'
        } ${hasValue ? 'pr-16' : 'pr-9'}`}
      />

      <div className="absolute right-0 top-0 h-full flex items-center">
        {hasValue && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Limpar responsável"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange({ value: '', personId: null });
              setSearchQuery('');
              inputRef.current?.focus();
            }}
            className="h-full min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={dropdownOpen ? 'Fechar lista de responsáveis' : 'Abrir lista de responsáveis'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (disabled) return;
            if (dropdownOpen) {
              setDropdownOpen(false);
              setSearchQuery('');
            } else {
              openDropdown();
              inputRef.current?.focus();
            }
          }}
          className="h-full min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 disabled:opacity-40"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {portalRoot &&
        dropdownOpen &&
        createPortal(
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label="Responsáveis operacionais"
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
                {canViewPii
                  ? 'Nenhum responsável correspondente no escopo local.'
                  : 'Nenhum codinome OP-... correspondente.'}
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isHighlighted = idx === effectiveHighlightedIndex;
                const isSelected = opt.id === selectedPersonId;
                return (
                  <div
                    key={opt.id}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => commitOption(opt)}
                    className={`min-h-[44px] px-3 py-2 cursor-pointer flex items-center justify-between gap-2 text-xs transition-colors ${
                      isHighlighted
                        ? 'bg-[#13294B] text-white'
                        : isSelected
                          ? 'bg-slate-100 text-[#13233D] font-semibold'
                          : 'text-[#1E293B] hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{opt.displayLabel}</div>
                      <div
                        className={`truncate text-[11px] ${
                          isHighlighted ? 'text-slate-200' : 'text-slate-500'
                        }`}
                      >
                        {opt.secondaryLabel}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono shrink-0 ${
                        isHighlighted ? 'text-slate-200' : 'text-slate-400'
                      }`}
                    >
                      {opt.codename}
                    </span>
                  </div>
                );
              })
            )}
          </div>,
          portalRoot
        )}
    </div>
  );
}
