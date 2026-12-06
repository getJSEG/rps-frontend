// @ts-nocheck
"use client";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Palette, MousePointer, Hand, Pencil, Type, Square, Circle as CircleIcon, 
  Star, Triangle, Plus, ArrowRight, Phone, Shield, Sun, ImagePlus, Lock, 
  Maximize, ZoomOut, ZoomIn, Layers, X, Menu, MapPin,
  Image as ImageIcon, EyeOff, Eye, Unlock, Trash2, AlignLeft, AlignCenter, 
  AlignRight, AlignJustify, ArrowDown, ArrowUp, RotateCw, AlertTriangle, QrCode, Grid3X3,
  List, ListOrdered, Copy, Crop, FlipHorizontal, FlipVertical, LayoutGrid, ChevronDown, ChevronUp,
  ChevronsUp, ChevronsDown, GripVertical, Edit3, Undo2, Redo2, Sliders, Check, RotateCcw
} from 'lucide-react';

export type DesignEditorExport = { file: Blob; designState: Record<string, unknown> };

const PPI = 96;
const SOURCE_PLACEHOLDER = '__source__';
const UPLOADED_ARTWORK_PLACEHOLDER = '__uploaded_artwork__';
const MAX_DESIGN_STATE_BYTES = 12 * 1024 * 1024;
const ALIGNABLE_TYPES = new Set(['shape', 'image', 'pattern', 'qr', 'text']);
const SNAP_THRESHOLD_PX = 6;
const PINCH_DEADZONE_PX = 10;

const FONT_CONFIG = [
  { name: 'Inter', google: 'Inter:wght@400;600;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-400-normal.woff' },
  { name: 'Roboto', google: 'Roboto:wght@400;500;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/roboto/files/roboto-latin-400-normal.woff' },
  { name: 'Open Sans', google: 'Open+Sans:wght@400;600;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/open-sans/files/open-sans-latin-400-normal.woff' },
  { name: 'Montserrat', google: 'Montserrat:wght@400;600;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/montserrat/files/montserrat-latin-400-normal.woff' },
  { name: 'Playfair Display', google: 'Playfair+Display:wght@400;600;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff' },
  { name: 'Dancing Script', google: 'Dancing+Script:wght@400;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff' },
  { name: 'Bebas Neue', google: 'Bebas+Neue', url: 'https://cdn.jsdelivr.net/npm/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff' },
  { name: 'Cinzel', google: 'Cinzel:wght@400;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/cinzel/files/cinzel-latin-400-normal.woff' },
  { name: 'Courier Prime', google: 'Courier+Prime:wght@400;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff' },
  { name: 'Caveat', google: 'Caveat:wght@400;700', url: 'https://cdn.jsdelivr.net/npm/@fontsource/caveat/files/caveat-latin-400-normal.woff' },
  { name: 'BBH Bogle', google: 'BBH+Bogle', url: 'https://cdn.jsdelivr.net/npm/@fontsource/bbh-bogle/files/bbh-bogle-latin-400-normal.woff' },
  { name: 'Black Ops One', google: 'Black+Ops+One', url: 'https://cdn.jsdelivr.net/npm/@fontsource/black-ops-one/files/black-ops-one-latin-400-normal.woff' },
  { name: 'Bungee Shade', google: 'Bungee+Shade', url: 'https://cdn.jsdelivr.net/npm/@fontsource/bungee-shade/files/bungee-shade-latin-400-normal.woff' },
  { name: 'Henny Penny', google: 'Henny+Penny', url: 'https://cdn.jsdelivr.net/npm/@fontsource/henny-penny/files/henny-penny-latin-400-normal.woff' },
  { name: 'Imperial Script', google: 'Imperial+Script', url: 'https://cdn.jsdelivr.net/npm/@fontsource/imperial-script/files/imperial-script-latin-400-normal.woff' },
  { name: 'Kablammo', google: 'Kablammo', url: 'https://cdn.jsdelivr.net/npm/@fontsource/kablammo/files/kablammo-latin-400-normal.woff' },
  { name: 'Lavishly Yours', google: 'Lavishly+Yours', url: 'https://cdn.jsdelivr.net/npm/@fontsource/lavishly-yours/files/lavishly-yours-latin-400-normal.woff' },
  { name: 'Lilita One', google: 'Lilita+One', url: 'https://cdn.jsdelivr.net/npm/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff' },
  { name: 'Titan One', google: 'Titan+One', url: 'https://cdn.jsdelivr.net/npm/@fontsource/titan-one/files/titan-one-latin-400-normal.woff' },
  { name: 'Updock', google: 'Updock', url: 'https://cdn.jsdelivr.net/npm/@fontsource/updock/files/updock-latin-400-normal.woff' },
  { name: 'WindSong', google: 'WindSong:wght@400;500', url: 'https://cdn.jsdelivr.net/npm/@fontsource/windsong/files/windsong-latin-400-normal.woff' },
];

const GOOGLE_FONTS = FONT_CONFIG.map(f => f.name);
const FONT_URLS = Object.fromEntries(FONT_CONFIG.map(f => [f.name, f.url]));
const GOOGLE_FONTS_LINK_HREF = `https://fonts.googleapis.com/css2?${FONT_CONFIG.map(f => `family=${f.google}`).join('&')}&display=swap`;

const generateId = () => Math.random().toString(36).substr(2, 9);

let verticalTextMeasurer = null;

const getVerticalTextMeasurer = () => {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!verticalTextMeasurer || !document.body.contains(verticalTextMeasurer)) {
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.position = 'fixed';
    el.style.left = '-99999px';
    el.style.top = '-99999px';
    el.style.visibility = 'hidden';
    el.style.pointerEvents = 'none';
    el.style.margin = '0';
    el.style.padding = '0';
    el.style.border = 'none';
    el.style.boxSizing = 'content-box';
    el.style.width = 'max-content';
    el.style.height = 'max-content';
    el.style.whiteSpace = 'pre';
    el.style.writingMode = 'vertical-rl';
    el.style.textOrientation = 'upright';
    document.body.appendChild(el);
    verticalTextMeasurer = el;
  }
  return verticalTextMeasurer;
};

const calculateTextDimensions = (
  text,
  fontSize,
  fontFamily = 'Inter',
  lineHeight = 1.2,
  letterSpacing = 0,
  vertical = false,
  listType = 'none'
) => {
  const safeLineHeight = lineHeight || 1.2;
  const safeLetterSpacing = letterSpacing || 0;

  if (!text) {
    return {
      width: Math.max(16, fontSize * 0.6),
      height: Math.max(16, fontSize * safeLineHeight)
    };
  }

  const lines = text.split('\n');

  if (vertical) {
    const measurer = getVerticalTextMeasurer();
    if (measurer) {
      measurer.style.fontSize = `${fontSize}px`;
      measurer.style.fontFamily = `"${fontFamily}", sans-serif`;
      measurer.style.lineHeight = String(safeLineHeight);
      measurer.style.letterSpacing = `${safeLetterSpacing}px`;

      if (listType === 'number' || listType === 'bullet') {
        measurer.innerHTML = '';
        const listEl = document.createElement(listType === 'number' ? 'ol' : 'ul');
        listEl.style.margin = '0';
        listEl.style.paddingLeft = '1.2em';
        listEl.style.listStyleType = listType === 'number' ? 'decimal' : 'disc';
        for (const line of lines) {
          const li = document.createElement('li');
          li.textContent = line || '\u200B';
          listEl.appendChild(li);
        }
        measurer.appendChild(listEl);
      } else {
        measurer.textContent = text;
      }

      const rect = measurer.getBoundingClientRect();
      measurer.textContent = '';

      if (rect.width > 0 && rect.height > 0) {
        return {
          width: Math.max(12, Math.ceil(rect.width) + 2),
          height: Math.max(12, Math.ceil(rect.height) + 2)
        };
      }
    }

    const maxChars = Math.max(1, ...lines.map(l => l.length));
    const width = Math.max(12, lines.length * fontSize * safeLineHeight);
    const height = Math.max(12, maxChars * fontSize * 1.25 + Math.max(0, maxChars) * safeLetterSpacing);
    return { width, height };
  }

  const tempCanvas = document.createElement('canvas');
  const ctx = tempCanvas.getContext('2d');
  ctx.font = `${fontSize}px "${fontFamily}", sans-serif`;

  const hasCanvasLetterSpacing = 'letterSpacing' in ctx;
  if (hasCanvasLetterSpacing) {
    ctx.letterSpacing = `${safeLetterSpacing}px`;
  }

  let maxWidth = 8;
  for (const line of lines) {
    const metrics = ctx.measureText(line);
    const glyphBoundsW = (metrics.actualBoundingBoxLeft || 0) + (metrics.actualBoundingBoxRight || 0);
    let w = Math.max(metrics.width, glyphBoundsW);
    if (!hasCanvasLetterSpacing && line.length > 1 && safeLetterSpacing !== 0) {
      w += (line.length - 1) * safeLetterSpacing;
    }
    if (w > maxWidth) maxWidth = w;
  }

  if (listType === 'bullet' || listType === 'number') {
    maxWidth += fontSize * 1.2;
  }

  const lineHeightPx = fontSize * safeLineHeight;
  const height = Math.max(fontSize * 0.8, lines.length * lineHeightPx);
  return { width: Math.max(12, maxWidth), height };
};

const getElementRotatedBounds = (el) => {
  const rad = ((el.rotation || 0) * Math.PI) / 180;
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const hw = el.width / 2;
  const hh = el.height / 2;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const corners = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh }
  ].map(c => ({
    x: cx + (c.x * cos - c.y * sin),
    y: cy + (c.x * sin + c.y * cos)
  }));

  return {
    minX: Math.min(...corners.map(c => c.x)),
    minY: Math.min(...corners.map(c => c.y)),
    maxX: Math.max(...corners.map(c => c.x)),
    maxY: Math.max(...corners.map(c => c.y))
  };
};

const mergeGuides = (guides) => {
  const map = new Map();
  for (const g of guides) {
    const key = `${g.orientation}:${Math.round(g.position * 100) / 100}`;
    const existing = map.get(key);
    if (existing) {
      existing.start = Math.min(existing.start, g.start);
      existing.end = Math.max(existing.end, g.end);
      existing.isArtboard = existing.isArtboard || g.isArtboard;
    } else {
      map.set(key, { ...g });
    }
  }
  return Array.from(map.values());
};

export default function App(props) {
  const ppi = props.pxPerInch > 0 ? props.pxPerInch : PPI;
  const toInches = (px) => (px / ppi).toFixed(2);
  const [isInitializing, setIsInitializing] = useState(true);
  const [elements, setElements] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [backgroundColor, setBackgroundColor] = useState('#ffffff');
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  
  const [dragAction, setDragAction] = useState(null); 
  const [selectionBox, setSelectionBox] = useState(null);
  const [alignmentGuides, setAlignmentGuides] = useState([]);
  const [editingTextId, setEditingTextId] = useState(null);
  
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [activeTool, setActiveTool] = useState('select'); 
  const [drawSettings, setDrawSettings] = useState({ color: '#111827', width: 5, opacity: 1 });

  const [isMobileToolsOpen, setIsMobileToolsOpen] = useState(false);
  const [isMobileLayersOpen, setIsMobileLayersOpen] = useState(false);
  const [isMobilePropertiesOpen, setIsMobilePropertiesOpen] = useState(false);
  const [isMobileHeaderMenuOpen, setIsMobileHeaderMenuOpen] = useState(false);
  const [layerDragState, setLayerDragState] = useState(null);
  const [renamingLayerId, setRenamingLayerId] = useState(null);
  const [renamingLayerValue, setRenamingLayerValue] = useState('');
  const layerItemRefs = useRef({});
  
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [qrInputValue, setQrInputValue] = useState('');
  const [showGrid, setShowGrid] = useState(false);
  const [showTemplate, setShowTemplate] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [activeTooltip, setActiveTooltip] = useState(null);

  const [menuState, setMenuState] = useState({ tools: true, add: true, props: true });
  const toggleMenu = (key) => setMenuState(prev => ({ ...prev, [key]: !prev[key] }));

  const [history, setHistory] = useState([[]]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const isUndoRedoAction = useRef(false);

  const fileInputRef = useRef(null);
  const customPatternInputRef = useRef(null);
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const activePointers = useRef(new Map());
  const touchRef = useRef(null);
  const wasMultiTouchRef = useRef(false);
  const dragStartElementsRef = useRef(null);

  const [croppingId, setCroppingId] = useState(null);
  const [cropAspect, setCropAspect] = useState('free');
  const cropSnapshotRef = useRef(null);

  useEffect(() => {
    const handleGlobalPointerEnd = (e) => {
      if (activePointers.current.has(e.pointerId)) {
        activePointers.current.delete(e.pointerId);
        if (activePointers.current.size < 2) {
          touchRef.current = null;
        }
        if (activePointers.current.size === 0) {
          wasMultiTouchRef.current = false;
        }
      }
    };
    window.addEventListener('pointerup', handleGlobalPointerEnd);
    window.addEventListener('pointercancel', handleGlobalPointerEnd);
    return () => {
      window.removeEventListener('pointerup', handleGlobalPointerEnd);
      window.removeEventListener('pointercancel', handleGlobalPointerEnd);
    };
  }, []);

  const getSnapTargets = useCallback((excludeIdsSet) => {
    const xTargets = [
      { value: 0, start: 0, end: canvasSize.height, isArtboard: true },
      { value: canvasSize.width / 2, start: 0, end: canvasSize.height, isArtboard: true },
      { value: canvasSize.width, start: 0, end: canvasSize.height, isArtboard: true },
    ];
    const yTargets = [
      { value: 0, start: 0, end: canvasSize.width, isArtboard: true },
      { value: canvasSize.height / 2, start: 0, end: canvasSize.width, isArtboard: true },
      { value: canvasSize.height, start: 0, end: canvasSize.width, isArtboard: true },
    ];

    for (const item of elements) {
      if (item.hidden || item.isTemplate || excludeIdsSet.has(item.id)) continue;
      if (!ALIGNABLE_TYPES.has(item.type)) continue;

      const b = getElementRotatedBounds(item);
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;

      xTargets.push(
        { value: b.minX, refMin: b.minY, refMax: b.maxY, isArtboard: false },
        { value: cx, refMin: b.minY, refMax: b.maxY, isArtboard: false },
        { value: b.maxX, refMin: b.minY, refMax: b.maxY, isArtboard: false }
      );
      yTargets.push(
        { value: b.minY, refMin: b.minX, refMax: b.maxX, isArtboard: false },
        { value: cy, refMin: b.minX, refMax: b.maxX, isArtboard: false },
        { value: b.maxY, refMin: b.minX, refMax: b.maxX, isArtboard: false }
      );
    }

    return { xTargets, yTargets };
  }, [elements, canvasSize.width, canvasSize.height]);

  const getVisualCrop = (el) => ({
    visL: el.flipX ? (el.cropR || 0) : (el.cropL || 0),
    visR: el.flipX ? (el.cropL || 0) : (el.cropR || 0),
    visT: el.flipY ? (el.cropB || 0) : (el.cropT || 0),
    visB: el.flipY ? (el.cropT || 0) : (el.cropB || 0),
  });

  const visualToStoredCrop = (el, { visL, visR, visT, visB }) => {
    const round1 = (v) => Math.round(Math.max(0, Math.min(95, v)) * 10) / 10;
    return {
      cropL: round1(el.flipX ? visR : visL),
      cropR: round1(el.flipX ? visL : visR),
      cropT: round1(el.flipY ? visB : visT),
      cropB: round1(el.flipY ? visT : visB),
    };
  };

  const startCropping = (el) => {
    if (!el || el.type !== 'image' || el.locked || el.isTemplate) return;
    cropSnapshotRef.current = {
      cropT: el.cropT || 0,
      cropR: el.cropR || 0,
      cropB: el.cropB || 0,
      cropL: el.cropL || 0,
    };
    setCroppingId(el.id);
    setCropAspect('free');
    setSelectedIds([el.id]);
    setIsMobilePropertiesOpen(false);
    setIsMobileToolsOpen(false);
    setIsMobileLayersOpen(false);
  };

  const finishCropping = (apply = true) => {
    if (!croppingId) return;
    if (!apply && cropSnapshotRef.current) {
      setElements(prev => prev.map(el => el.id === croppingId ? { ...el, ...cropSnapshotRef.current } : el));
    } else if (apply) {
      pushHistory(elements);
    }
    setCroppingId(null);
    cropSnapshotRef.current = null;
  };

  const applyCropPreset = (preset) => {
    setCropAspect(preset);
    if (preset === 'free' || !croppingId) return;
    const target = elements.find(el => el.id === croppingId);
    if (!target) return;

    const [rw, rh] = preset.split(':').map(Number);
    const targetRatio = rw / rh;
    const imgRatio = target.width / Math.max(1, target.height);

    let visL = 0, visR = 0, visT = 0, visB = 0;
    if (imgRatio > targetRatio) {
      const desiredW = target.height * targetRatio;
      const trimPct = ((target.width - desiredW) / target.width) * 100;
      visL = trimPct / 2;
      visR = trimPct / 2;
    } else {
      const desiredH = target.width / targetRatio;
      const trimPct = ((target.height - desiredH) / target.height) * 100;
      visT = trimPct / 2;
      visB = trimPct / 2;
    }

    const stored = visualToStoredCrop(target, { visL, visR, visT, visB });
    setElements(prev => prev.map(el => el.id === croppingId ? { ...el, ...stored } : el));
  };

  const resetCrop = (targetId) => {
    setCropAspect('free');
    const resetProps = { cropT: 0, cropR: 0, cropB: 0, cropL: 0 };
    if (croppingId === targetId) {
      setElements(prev => prev.map(el => el.id === targetId ? { ...el, ...resetProps } : el));
    } else {
      updateElements([targetId], resetProps);
    }
  };

  useEffect(() => {
    const loadScript = (src) => {
      if (!document.querySelector(`script[src="${src}"]`)) {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        document.head.appendChild(script);
      }
    };
    
    loadScript('https://cdnjs.cloudflare.com/ajax/libs/opentype.js/1.3.4/opentype.min.js');

    const linkId = 'google-fonts-link';
    let link = document.getElementById(linkId);
    if (!link) {
      link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    link.href = GOOGLE_FONTS_LINK_HREF;

    const syncTextBoxesToFonts = () => {
      setElements(prev => prev.map(el => {
        if (el.type !== 'text') return el;
        const dims = calculateTextDimensions(
          el.text,
          el.fontSize,
          el.fontFamily,
          el.lineHeight || 1.2,
          el.letterSpacing || 0,
          el.vertical,
          el.listType
        );
        const sX = el.scaleX !== undefined ? el.scaleX : 1;
        const sY = el.scaleY !== undefined ? el.scaleY : 1;
        return { ...el, width: dims.width * sX, height: dims.height * sY };
      }));
    };

    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(syncTextBoxesToFonts);
      document.fonts.addEventListener?.('loadingdone', syncTextBoxesToFonts);
    }

    setSelectedIds([]);
    setEditingTextId(null);
    setRenamingLayerId(null);
    setCroppingId(null);
    setAlignmentGuides([]);
    setHistory([[]]);
    setHistoryIndex(0);

    const saved = props.initialDesignState;
    const hasSavedElements = saved && Array.isArray(saved.elements);

    setElements([]);
    setBackgroundColor(saved?.backgroundColor || '#ffffff');

    exImgTemplate(props.source, props.sourceSize.width, props.sourceSize.height);

    if (hasSavedElements) {
      const hasUploadBase = saved.elements.some(el => el.src === SOURCE_PLACEHOLDER);
      
      const restored = saved.elements.map(el => {
        let updatedSrc = el.src;
        if (updatedSrc === SOURCE_PLACEHOLDER) {
          updatedSrc = props.source;
        } else if (updatedSrc === UPLOADED_ARTWORK_PLACEHOLDER && props.initialImageLayer?.url) {
          updatedSrc = props.initialImageLayer.url;
        }
        const scaleX = el.scaleX !== undefined ? el.scaleX : 1;
        const scaleY = el.scaleY !== undefined ? el.scaleY : 1;
        if (el.type === 'text') {
          const dims = calculateTextDimensions(
            el.text,
            el.fontSize,
            el.fontFamily,
            el.lineHeight || 1.2,
            el.letterSpacing || 0,
            el.vertical,
            el.listType
          );
          return {
            ...el,
            scaleX,
            scaleY,
            width: dims.width * scaleX,
            height: dims.height * scaleY,
            src: updatedSrc
          };
        }
        return { 
          ...el, 
          scaleX, 
          scaleY, 
          src: updatedSrc 
        };
      });

      const restoredIds = new Set(restored.map(el => el.id));
      setElements(prev => [
        ...restored,
        ...prev.filter(el => !restoredIds.has(el.id) && !(hasUploadBase && !el.isTemplate && el.src === props.source))
      ]);
      setHistory([JSON.parse(JSON.stringify(restored))]);
    }

    const initTimer = setTimeout(() => setIsInitializing(false), 600);
    return () => {
      clearTimeout(initTimer);
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.removeEventListener?.('loadingdone', syncTextBoxesToFonts);
      }
    };
  }, [props.source, props.sourceSize.width, props.sourceSize.height, props.initialDesignState]);

  useEffect(() => {
    setElements(prev =>
      prev.map(el => (el.isTemplate ? { ...el, flipX: Boolean(props.mirrorTemplate) } : el))
    );
  }, [props.mirrorTemplate]);

  const exImgTemplate = (src, width, height) => {
    const isUpload = src.startsWith('blob:');
    setCanvasSize({ width, height });
    if (containerRef.current) {
      const containerW = Math.max(100, containerRef.current.clientWidth - 80);
      const containerH = Math.max(100, containerRef.current.clientHeight - 80);
      const scaleX = containerW / width;
      const scaleY = containerH / height;
      setZoomLevel(Math.max(0.05, Math.min(scaleX, scaleY, 1.5)));
      setPanOffset({ x: 0, y: 0 }); 
    }
    
    let initialLayers = [];

    if (props.initialImageLayer && props.initialImageLayer.fresh && (!props.initialDesignState || Object.keys(props.initialDesignState).length === 0)) {
      const { url, width: imgW, height: imgH } = props.initialImageLayer;
      const renderW = Math.min(imgW, width * 0.8);
      const renderH = (renderW / imgW) * imgH;
      initialLayers.push({
        id: generateId(), type: 'image', name: 'Uploaded Artwork',
        src: url, origImgWidth: imgW, origImgHeight: imgH,
        x: (width - renderW) / 2, y: (height - renderH) / 2,
        width: renderW, height: renderH, rotation: 0, locked: false, hidden: false, opacity: 1, isTemplate: false,
        flipX: false, flipY: false, scaleX: 1, scaleY: 1
      });
    }

    const templateElement = {
      id: generateId(), type: 'image', name: isUpload ? 'Background Image' : 'Locked Template',
      src: src, origImgWidth: width, origImgHeight: height,
      x: 0, y: 0, width: width, height: height, rotation: 0,
      locked: !isUpload, hidden: false, opacity: 1, isTemplate: !isUpload,
      flipX: Boolean(props.mirrorTemplate),
      flipY: false, scaleX: 1, scaleY: 1 
    };

    if (!src.startsWith('data:')) {
      initialLayers.push(templateElement);
    }
    
    setElements(prev => [...prev.filter(el => !el.isTemplate && el.name !== 'Uploaded Artwork'), ...initialLayers]);
    setShowTemplate(true); 
    setActiveTool('select');
    if (window.innerWidth < 768) setIsMobileToolsOpen(false);
  };

  const pushHistory = useCallback((newElements) => {
    if (isUndoRedoAction.current) {
      isUndoRedoAction.current = false;
      return;
    }
    setHistory(prev => {
      const next = prev.slice(0, historyIndex + 1);
      next.push(JSON.parse(JSON.stringify(newElements)));
      if (next.length > 50) next.shift();
      return next;
    });
    setHistoryIndex(prev => Math.min(prev + 1, 50));
  }, [historyIndex]);

  const handleUndo = () => {
    if (historyIndex > 0) {
      isUndoRedoAction.current = true;
      const prevElements = JSON.parse(JSON.stringify(history[historyIndex - 1]));
      
      setElements(currentElements => {
        const templates = currentElements.filter(el => el.isTemplate);
        if (templates.length > 0) {
          const stateWithoutTemplates = prevElements.filter(el => !el.isTemplate);
          return [...stateWithoutTemplates, ...templates];
        }
        return prevElements;
      });
      setHistoryIndex(prev => prev - 1);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      isUndoRedoAction.current = true;
      const nextElements = JSON.parse(JSON.stringify(history[historyIndex + 1]));
      
      setElements(currentElements => {
        const templates = currentElements.filter(el => el.isTemplate);
        if (templates.length > 0) {
          const stateWithoutTemplates = nextElements.filter(el => !el.isTemplate);
          return [...stateWithoutTemplates, ...templates];
        }
        return nextElements;
      });
      setHistoryIndex(prev => prev + 1);
    }
  };

  const updateElementsState = useCallback((newElements) => {
    setElements(newElements);
    pushHistory(newElements);
  }, [pushHistory]);

  const startRenamingLayer = (el, e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (!el || el.isTemplate) return;
    setRenamingLayerId(el.id);
    setRenamingLayerValue(el.name || '');
  };

  const commitLayerRename = () => {
    if (!renamingLayerId) return;
    const trimmed = renamingLayerValue.trim();
    const target = elements.find(el => el.id === renamingLayerId);
    if (target && trimmed && trimmed !== target.name) {
      updateElementsState(
        elements.map(el => (el.id === renamingLayerId ? { ...el, name: trimmed } : el))
      );
    }
    setRenamingLayerId(null);
    setRenamingLayerValue('');
  };

  const cancelLayerRename = () => {
    setRenamingLayerId(null);
    setRenamingLayerValue('');
  };

  // Move single layer or group of layers up (forward) or down (backward) in stack
  const moveLayers = useCallback((targetIdsList, direction) => {
    const idsSet = new Set(Array.isArray(targetIdsList) ? targetIdsList : [targetIdsList]);
    if (idsSet.size === 0) return;

    const nonTemplates = elements.filter(el => !el.isTemplate);
    const templates = elements.filter(el => el.isTemplate);
    const next = [...nonTemplates];
    let changed = false;

    if (direction === 'up' || direction === 'forward') {
      for (let i = next.length - 2; i >= 0; i--) {
        if (idsSet.has(next[i].id) && !idsSet.has(next[i + 1].id)) {
          [next[i], next[i + 1]] = [next[i + 1], next[i]];
          changed = true;
        }
      }
    } else if (direction === 'down' || direction === 'backward') {
      for (let i = 1; i < next.length; i++) {
        if (idsSet.has(next[i].id) && !idsSet.has(next[i - 1].id)) {
          [next[i], next[i - 1]] = [next[i - 1], next[i]];
          changed = true;
        }
      }
    } else if (direction === 'front' || direction === 'top') {
      const unselected = next.filter(el => !idsSet.has(el.id));
      const selected = next.filter(el => idsSet.has(el.id));
      const reordered = [...unselected, ...selected];
      changed = reordered.some((el, idx) => el.id !== next[idx].id);
      if (changed) {
        updateElementsState([...reordered, ...templates]);
        return;
      }
    } else if (direction === 'back' || direction === 'bottom') {
      const selected = next.filter(el => idsSet.has(el.id));
      const unselected = next.filter(el => !idsSet.has(el.id));
      const reordered = [...selected, ...unselected];
      changed = reordered.some((el, idx) => el.id !== next[idx].id);
      if (changed) {
        updateElementsState([...reordered, ...templates]);
        return;
      }
    }

    if (changed) {
      updateElementsState([...next, ...templates]);
    }
  }, [elements, updateElementsState]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape' && croppingId) {
        e.preventDefault();
        finishCropping(false);
        return;
      }
      if (e.key === 'Enter' && croppingId) {
        e.preventDefault();
        finishCropping(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo(); else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === ']') {
        e.preventDefault();
        if (selectedIds.length > 0) moveLayers(selectedIds, e.shiftKey ? 'front' : 'forward');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '[') {
        e.preventDefault();
        if (selectedIds.length > 0) moveLayers(selectedIds, e.shiftKey ? 'back' : 'backward');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [historyIndex, history, croppingId, elements, selectedIds, moveLayers]);

  const fetchBlobAsBase64 = async (url) => {
    try {
      if (url && url.startsWith('data:')) return url;
      const blob = await fetch(url).then(r => r.blob());
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
    } catch (e) {
      console.warn("Failed to fetch image for base64 embed:", e);
      return url; 
    }
  };

  const handleExportSVG = async (saveToFlow = false) => {
    if (elements.length === 0) return;
    setIsExporting(true);

    if (!window.opentype) {
      await new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/opentype.js/1.3.4/opentype.min.js';
        script.onload = resolve;
        script.onerror = resolve; 
        document.head.appendChild(script);
      });
    }
    
    try {
      const escapedFontsHref = GOOGLE_FONTS_LINK_HREF.replace(/&/g, '&amp;');
      let defsContent = `
        <style>
          @import url('${escapedFontsHref}');
        </style>
      `;
      let bodyContent = '';

      for (const el of elements) {
        if (el.hidden || el.isTemplate) continue;

        const scaleXVal = el.type === 'text' && el.scaleX !== undefined ? el.scaleX : 1;
        const scaleYVal = el.type === 'text' && el.scaleY !== undefined ? el.scaleY : 1;
        const baseWidth = el.width / scaleXVal;
        const baseHeight = el.height / scaleYVal;

        const centerX = el.width / 2;
        const centerY = el.height / 2;
        const flipX = el.flipX ? -1 : 1;
        const flipY = el.flipY ? -1 : 1;
        
        const transform = `translate(${el.x}, ${el.y}) rotate(${el.rotation || 0} ${centerX} ${centerY}) translate(${centerX}, ${centerY}) scale(${flipX * scaleXVal}, ${flipY * scaleYVal}) translate(${-baseWidth / 2}, ${-baseHeight / 2})`;
        let elementSvg = '';

        if (el.type === 'shape') {
          const fill = el.fill || '#000000';
          const shapeCenterX = baseWidth / 2;
          const shapeCenterY = baseHeight / 2;
          switch(el.shapeType) {
            case 'rect': elementSvg = `<rect width="${baseWidth}" height="${baseHeight}" fill="${fill}" />`; break;
            case 'circle': elementSvg = `<ellipse cx="${shapeCenterX}" cy="${shapeCenterY}" rx="${shapeCenterX}" ry="${shapeCenterY}" fill="${fill}" />`; break;
            case 'star': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="${fill}" /></g>`; break;
            case 'triangle': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})"><polygon points="12 2 22 21 2 21" fill="${fill}" /></g>`; break;
            case 'cross': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})"><path d="M19 10h-5V5h-4v5H5v4h5v5h4v-5h5v-4z" fill="${fill}" /></g>`; break;
            case 'arrow': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})"><path d="M5 13h11.586l-5.293 5.293 1.414 1.414L20.414 12l-7.707-7.707-1.414 1.414L16.586 11H5v2z" fill="${fill}" /></g>`; break;
            case 'phone': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" fill="${fill}" /></g>`; break;
            case 'pin': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></g>`; break;
            case 'sun': elementSvg = `<g transform="scale(${baseWidth/24}, ${baseHeight/24})"><circle cx="12" cy="12" r="5" fill="${fill}"/><path d="M12 1v2m0 18v2M4.22 4.22l1.42 1.42m12.72 12.72l1.42 1.42M1 12h2m18 0h2M4.22 19.78l1.42-1.42m12.72-12.72l1.42-1.42" stroke="${fill}" stroke-width="2" stroke-linecap="round"/></g>`; break;
            default: elementSvg = `<rect width="${baseWidth}" height="${baseHeight}" fill="${fill}" />`;
          }
        } else if (el.type === 'image' || el.type === 'qr') {
          let srcBase64 = el.src;
          if (el.type === 'qr') {
            const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(el.qrData || 'https://example.com')}&color=${(el.qrColor || '#000000').replace('#','')}&bgcolor=${(el.qrBgColor || '#ffffff').replace('#','')}`;
            srcBase64 = await fetchBlobAsBase64(qrUrl);
          } else {
            srcBase64 = await fetchBlobAsBase64(el.src);
          }
          const canvasScaleFactor = Math.max(canvasSize.width, canvasSize.height) / 800;
          const strokeWidth = (el.strokeWidth || 0) * canvasScaleFactor;
          const cornerRadius = (el.cornerRadius || 0) * canvasScaleFactor;
          const cropT = el.cropT || 0;
          const cropR = el.cropR || 0;
          const cropB = el.cropB || 0;
          const cropL = el.cropL || 0;
          const hasCrop = cropT > 0 || cropR > 0 || cropB > 0 || cropL > 0;
          
          let imgTag = `<image href="${srcBase64}" xlink:href="${srcBase64}" width="${baseWidth}" height="${baseHeight}" preserveAspectRatio="none" />`;
          
          if (hasCrop || strokeWidth > 0 || cornerRadius > 0) {
            const maskId = `mask-${el.id}`;
            const clipX = (cropL / 100) * baseWidth;
            const clipY = (cropT / 100) * baseHeight;
            const clipW = Math.max(1, ((100 - cropL - cropR) / 100) * baseWidth);
            const clipH = Math.max(1, ((100 - cropT - cropB) / 100) * baseHeight);
            defsContent += `<clipPath id="${maskId}"><rect x="${clipX}" y="${clipY}" width="${clipW}" height="${clipH}" rx="${cornerRadius}" ry="${cornerRadius}" /></clipPath>`;
            elementSvg = `<g clip-path="url(#${maskId})">${imgTag}</g>`;
            if (strokeWidth > 0) {
              elementSvg += `<rect x="${clipX}" y="${clipY}" width="${clipW}" height="${clipH}" rx="${cornerRadius}" ry="${cornerRadius}" fill="none" stroke="${el.strokeColor || '#000000'}" stroke-width="${strokeWidth * 2}" />`;
            }
          } else {
            elementSvg = imgTag;
          }

        } else if (el.type === 'pattern') {
          const patternId = `pattern-${el.id}`;
          const scaledSize = (el.patternSize || 150) * (el.patternScale || 1);
          const srcBase64 = await fetchBlobAsBase64(el.src);
          defsContent += `
            <pattern id="${patternId}" patternUnits="userSpaceOnUse" width="${scaledSize}" height="${scaledSize}">
              <image href="${srcBase64}" xlink:href="${srcBase64}" width="${scaledSize}" height="${scaledSize}" preserveAspectRatio="none" />
            </pattern>`;
          elementSvg = `<rect width="${baseWidth}" height="${baseHeight}" fill="url(#${patternId})" />`;

        } else if (el.type === 'drawing') {
          const points = el.points.map(p => `${p.x},${p.y}`).join(' ');
          elementSvg = `<polyline points="${points}" fill="none" stroke="${el.stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`;

        } else if (el.type === 'text') {
          const fontUrl = FONT_URLS[el.fontFamily] || FONT_URLS['Inter']; 
          try {
            const font = await new Promise((resolve) => {
              if (!window.opentype) {
                resolve(null);
              } else {
                window.opentype.load(fontUrl, (err, f) => {
                  if (err) resolve(null);
                  else resolve(f);
                });
              }
            });

            if (font) {
              const lines = el.text.split('\n');
              const lineHeightPx = el.fontSize * (el.lineHeight || 1.2);
              const ascender = font.ascender / font.unitsPerEm * el.fontSize;
              
              let shadowPaths = '';
              let strokePaths = '';
              let fillPaths = '';

              const hasShadow = el.shadowColor && (el.shadowBlur > 0 || el.shadowX !== 0 || el.shadowY !== 0);
              const hasStroke = el.strokeWidth > 0 && el.strokeColor;
              const canvasScaleFactor = Math.max(canvasSize.width, canvasSize.height) / 800;

              let currentY = ascender;
              for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                if (line.trim() === '') {
                   currentY += lineHeightPx;
                   continue;
                }
                const textWidth = font.getAdvanceWidth(line, el.fontSize);
                let currentX = 0;
                
                if (el.textAlign === 'center') {
                  currentX = (baseWidth - textWidth) / 2;
                } else if (el.textAlign === 'right') {
                  currentX = baseWidth - textWidth;
                }

                if (hasShadow) {
                  const sOffsetX = (el.shadowX || 0) * canvasScaleFactor;
                  const sOffsetY = (el.shadowY || 0) * canvasScaleFactor;
                  const sPath = font.getPath(line, currentX + sOffsetX, currentY + sOffsetY, el.fontSize);
                  sPath.fill = el.shadowColor;
                  shadowPaths += sPath.toSVG();
                }

                if (hasStroke) {
                  const strokeWidthPx = el.strokeWidth * canvasScaleFactor;
                  const stPath = font.getPath(line, currentX, currentY, el.fontSize);
                  stPath.fill = 'none';
                  stPath.stroke = el.strokeColor;
                  stPath.strokeWidth = strokeWidthPx;
                  strokePaths += stPath.toSVG();
                }

                const fPath = font.getPath(line, currentX, currentY, el.fontSize);
                fPath.fill = el.fill || '#000000';
                fillPaths += fPath.toSVG();

                currentY += lineHeightPx;
              }

              elementSvg = `<g>${shadowPaths}${strokePaths}${fillPaths}</g>`;
            } else {
               const lines = el.text.split('\n');
               const lineHeightPx = el.fontSize * (el.lineHeight || 1.2);
               let yOffset = el.fontSize;
               let fallbackText = '';
               
               for (const line of lines) {
                 if (line.trim() === '') {
                   yOffset += lineHeightPx;
                   continue;
                 }
                 
                 let anchor = "start";
                 let xPos = 0;
                 if (el.textAlign === 'center') { anchor = "middle"; xPos = baseWidth / 2; }
                 else if (el.textAlign === 'right') { anchor = "end"; xPos = baseWidth; }
                 
                 fallbackText += `<text x="${xPos}" y="${yOffset}" font-family="${el.fontFamily}" font-size="${el.fontSize}" fill="${el.fill}" text-anchor="${anchor}">${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text>`;
                 yOffset += lineHeightPx;
               }
               elementSvg = fallbackText;
            }
          } catch (err) {
             console.error("Text outlining failed, using fallback", err);
          }
        }

        const safeLayerName = (el.name || `${el.type}-Layer`)
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        bodyContent += `<g id="${el.id}" data-name="${safeLayerName}" transform="${transform}" opacity="${el.opacity !== undefined ? el.opacity : 1}">${elementSvg}</g>`;
      }

      const svgString = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${canvasSize.width}" height="${canvasSize.height}" viewBox="0 0 ${canvasSize.width} ${canvasSize.height}">
  <defs>${defsContent}</defs>
  <rect width="100%" height="100%" fill="${backgroundColor}"/>
  ${bodyContent}
</svg>`;

      const blob = new Blob([svgString], { type: 'image/svg+xml' });

      if (saveToFlow) {
        const layers = elements.filter(el => !el.isTemplate).map(el => {
          let safeSrc = el.src;
          if (safeSrc === props.source) {
            safeSrc = SOURCE_PLACEHOLDER;
          } else if (props.initialImageLayer && safeSrc === props.initialImageLayer.url) {
            safeSrc = UPLOADED_ARTWORK_PLACEHOLDER;
          }
          return { ...el, src: safeSrc };
        });

        let designState = { elements: layers, backgroundColor };
        if (JSON.stringify(designState).length > MAX_DESIGN_STATE_BYTES) designState = {};
        
        await props.onExport({ file: blob, designState });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'vector-design.svg';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.error("SVG Export Error:", e);
      alert("Failed to export SVG vector.");
    } finally {
      setIsExporting(false);
    }
  };
  
  const insertElementUnderTemplates = (newElement) => {
    const newElementsList = (() => {
      const templates = elements.filter(el => el.isTemplate);
      const others = elements.filter(el => !el.isTemplate);
      return [...others, newElement, ...templates];
    })();
    updateElementsState(newElementsList);
  };

  const calculateInitialSize = (scaleFactor) => Math.max(150, Math.min(canvasSize.width, canvasSize.height) * scaleFactor);

  const addShape = (shapeType) => {
    const size = calculateInitialSize(0.15);
    const newElement = {
      id: generateId(), type: 'shape', shapeType: shapeType,
      name: `${shapeType.charAt(0).toUpperCase() + shapeType.slice(1)} Shape`,
      x: canvasSize.width / 2 - size / 2, y: canvasSize.height / 2 - size / 2,
      width: size, height: size, fill: '#3b82f6', rotation: 0, locked: false, hidden: false, isTemplate: false,
      flipX: false, flipY: false, scaleX: 1, scaleY: 1, opacity: 1
    };
    insertElementUnderTemplates(newElement);
    setSelectedIds([newElement.id]);
    setShowShapeMenu(false);
    setActiveTool('select');
    if (window.innerWidth < 768) {
      setIsMobileToolsOpen(false);
      setIsMobilePropertiesOpen(true);
    }
    if (!menuState.props) toggleMenu('props');
  };

  const handleAddQR = () => {
    if (!qrInputValue.trim()) return;
    const size = calculateInitialSize(0.2);
    const newElement = {
      id: generateId(), type: 'qr', name: `QR Code`,
      qrData: qrInputValue, qrColor: '#000000', qrBgColor: '#ffffff',
      strokeColor: '#000000', strokeWidth: 0, cornerRadius: 0,
      x: canvasSize.width / 2 - size / 2, y: canvasSize.height / 2 - size / 2,
      width: size, height: size, rotation: 0, locked: false, hidden: false, opacity: 1, isTemplate: false,
      flipX: false, flipY: false, scaleX: 1, scaleY: 1
    };
    insertElementUnderTemplates(newElement);
    setSelectedIds([newElement.id]);
    setIsQRModalOpen(false);
    setQrInputValue('');
    setActiveTool('select');
    if (window.innerWidth < 768) {
      setIsMobileToolsOpen(false);
      setIsMobilePropertiesOpen(true);
    }
  };

  const addElement = (type) => {
    const centerX = canvasSize.width / 2;
    const centerY = canvasSize.height / 2;
    const activeCount = elements.filter(el => !el.isTemplate).length;
    let newElement = { 
      id: generateId(), locked: false, hidden: false, rotation: 0, isTemplate: false, opacity: 1, flipX: false, flipY: false, scaleX: 1, scaleY: 1,
      name: `Text ${activeCount + 1}`
    };

    if (type === 'text') {
      const fontSize = Math.max(32, Math.round(canvasSize.height * 0.04));
      const textVal = 'Double click to edit text';
      const dims = calculateTextDimensions(textVal, fontSize, 'Inter', 1.2, 0, false, 'none');

      newElement = { 
        ...newElement, type: 'text', text: textVal,
        fontSize: fontSize, width: dims.width, height: dims.height, fill: '#111827', fontFamily: 'Inter',
        textAlign: 'center', vertical: false, strokePosition: 'outside',
        strokeColor: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 0, shadowX: 0, shadowY: 0,
        listType: 'none', lineHeight: 1.2, letterSpacing: 0,
        x: centerX - dims.width / 2, y: centerY - dims.height / 2 
      };
    }
    insertElementUnderTemplates(newElement);
    setSelectedIds([newElement.id]);
    setActiveTool('select');
    if (window.innerWidth < 768) {
      setIsMobileToolsOpen(false);
      setIsMobilePropertiesOpen(true);
    }
    if (!menuState.props) toggleMenu('props');
  };

  const handleFileUpload = (e, isCustomPattern = false) => {
    const file = e.target.files[0];
    if (!file) return;

    const processFileContent = (src, width, height, defaultName) => {
      const activeCount = elements.filter(el => !el.isTemplate).length;
      if (isCustomPattern) {
        const canvasMinDim = Math.min(canvasSize.width, canvasSize.height);
        const basePatternSize = Math.max(100, canvasMinDim * 0.15);

        const newElement = {
          id: generateId(), type: 'pattern', patternType: 'custom',
          name: `Custom Pattern`, src: src, origImgWidth: width, origImgHeight: height,
          x: 0, y: 0, width: canvasSize.width, height: canvasSize.height, 
          fill: '#ffffff', rotation: 0, locked: false, hidden: false, isTemplate: false,
          flipX: false, flipY: false, scaleX: 1, scaleY: 1, opacity: 1, patternSize: basePatternSize, patternScale: 1
        };
        insertElementUnderTemplates(newElement);
        setSelectedIds([newElement.id]);
      } else {
        const renderW = Math.min(width, canvasSize.width * 0.8);
        const renderH = (renderW / width) * height;
        const newElement = {
          id: generateId(), type: 'image', name: `${defaultName} ${activeCount + 1}`,
          src: src, origImgWidth: width, origImgHeight: height,
          x: (canvasSize.width - renderW) / 2, y: (canvasSize.height - renderH) / 2,
          width: renderW, height: renderH, rotation: 0, locked: false, hidden: false, opacity: 1, isTemplate: false,
          flipX: false, flipY: false, scaleX: 1, scaleY: 1
        };
        insertElementUnderTemplates(newElement);
        setSelectedIds([newElement.id]);
        if (!menuState.props) toggleMenu('props');
      }
      setActiveTool('select');
      if (window.innerWidth < 768) {
        setIsMobileToolsOpen(false);
        setIsMobilePropertiesOpen(true);
      }
    };

    if (file.type === 'image/svg+xml' || file.name.endsWith('.svg')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const svgText = event.target.result;
          const parser = new DOMParser();
          const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');
          const svgEl = svgDoc.querySelector('svg');
          if (!svgEl) throw new Error("Invalid SVG");

          if (!svgEl.getAttribute('xmlns')) svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          
          const parseDimension = (val) => {
            if (!val) return null;
            const str = String(val).toLowerCase();
            const num = parseFloat(str);
            if (isNaN(num)) return null;
            if (str.includes('in')) return num * 96;
            if (str.includes('cm')) return num * (96 / 2.54);
            if (str.includes('mm')) return num * (96 / 25.4);
            if (str.includes('pt')) return num * (96 / 72);
            return num * (96 / 72);
          };

          let width = null; let height = null;
          const wAttr = parseDimension(svgEl.getAttribute('width'));
          const hAttr = parseDimension(svgEl.getAttribute('height'));
          
          if (wAttr && hAttr) {
            width = wAttr; height = hAttr;
          } else {
            const viewBox = svgEl.getAttribute('viewBox');
            if (viewBox) {
              const parts = viewBox.split(/[\s,]+/).map(Number);
              if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) { 
                width = parts[2] * (96 / 72); 
                height = parts[3] * (96 / 72); 
              }
            }
          }
          if (!width || !height) { width = 800; height = 600; }

          const serializer = new XMLSerializer();
          const svgString = serializer.serializeToString(svgDoc);
          const dataUrl = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)));
          processFileContent(dataUrl, width, height, 'SVG Graphic');
        } catch (err) { console.error("Failed to parse SVG:", err); }
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new window.Image();
        img.onload = () => {
          processFileContent(event.target.result, img.width, img.height, isCustomPattern ? 'Pattern' : 'Photo');
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  // Smooth Pointer-Based Layer Dragging (Desktop & Mobile)
  const handleLayerPointerDown = (e, id, startIdx, displayLayers) => {
    if (renamingLayerId) return;
    e.stopPropagation();
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}

    const itemRects = displayLayers.map(item => {
      const domEl = layerItemRefs.current[item.id];
      if (!domEl) return { top: 0, height: 68, midY: 34 };
      const r = domEl.getBoundingClientRect();
      return { top: r.top, height: r.height, midY: r.top + r.height / 2 };
    });

    setLayerDragState({
      id,
      pointerId: e.pointerId,
      startY: e.clientY,
      currentY: e.clientY,
      startIdx,
      hoverIdx: startIdx,
      itemRects,
      displayIds: displayLayers.map(item => item.id),
    });
  };

  const handleLayerPointerMove = (e) => {
    if (!layerDragState || e.pointerId !== layerDragState.pointerId) return;
    e.stopPropagation();
    const { startY, startIdx, itemRects } = layerDragState;
    const deltaY = e.clientY - startY;
    const draggedMidY = itemRects[startIdx].midY + deltaY;

    let hoverIdx = startIdx;
    if (deltaY < 0) {
      for (let i = startIdx - 1; i >= 0; i--) {
        if (draggedMidY < itemRects[i].midY) {
          hoverIdx = i;
        }
      }
    } else if (deltaY > 0) {
      for (let i = startIdx + 1; i < itemRects.length; i++) {
        if (draggedMidY > itemRects[i].midY) {
          hoverIdx = i;
        }
      }
    }

    setLayerDragState(prev => prev ? { ...prev, currentY: e.clientY, hoverIdx } : null);
  };

  const handleLayerPointerUp = (e) => {
    if (!layerDragState || e.pointerId !== layerDragState.pointerId) return;
    e.stopPropagation();
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (err) {}

    const { startIdx, hoverIdx, displayIds } = layerDragState;
    setLayerDragState(null);

    if (startIdx !== hoverIdx) {
      const reorderedDisplayIds = [...displayIds];
      const [movedId] = reorderedDisplayIds.splice(startIdx, 1);
      reorderedDisplayIds.splice(hoverIdx, 0, movedId);

      const nonTemplateMap = new Map(
        elements.filter(el => !el.isTemplate).map(el => [el.id, el])
      );
      const templates = elements.filter(el => el.isTemplate);
      const reorderedNonTemplates = [...reorderedDisplayIds]
        .reverse()
        .map(itemId => nonTemplateMap.get(itemId))
        .filter(Boolean);

      updateElementsState([...reorderedNonTemplates, ...templates]);
    }
  };

  const toggleLayerProperty = (id, property) => {
    updateElementsState(elements.map(el => el.id === id ? { ...el, [property]: !el[property] } : el));
  };
  
  const updateElements = (ids, newProps) => {
    updateElementsState(elements.map((el) => {
      if (ids.includes(el.id)) {
        const updated = { ...el, ...newProps };
        if (updated.type === 'text') {
          const textChanged = newProps.text !== undefined;
          const layoutChanged =
            newProps.fontSize !== undefined ||
            newProps.fontFamily !== undefined ||
            newProps.lineHeight !== undefined ||
            newProps.letterSpacing !== undefined ||
            newProps.vertical !== undefined ||
            newProps.listType !== undefined;
          if (textChanged || layoutChanged) {
            const dims = calculateTextDimensions(
              updated.text,
              updated.fontSize,
              updated.fontFamily,
              updated.lineHeight || 1.2,
              updated.letterSpacing || 0,
              updated.vertical,
              updated.listType
            );
            const scaleX = updated.scaleX !== undefined ? updated.scaleX : (el.scaleX !== undefined ? el.scaleX : 1);
            const scaleY = updated.scaleY !== undefined ? updated.scaleY : (el.scaleY !== undefined ? el.scaleY : 1);
            updated.width = dims.width * scaleX;
            updated.height = dims.height * scaleY;
          }
        }
        return updated;
      }
      return el;
    }));
  };
  
  const deleteSelected = () => {
    updateElementsState(elements.filter((el) => !selectedIds.includes(el.id)));
    setSelectedIds([]);
  };

  const duplicateElement = (id) => {
    const elToCopy = elements.find(el => el.id === id);
    if (!elToCopy) return;
    const offset = Math.max(20, canvasSize.width * 0.02);
    const newElement = {
      ...elToCopy, id: generateId(), name: `${elToCopy.name} (Copy)`,
      x: elToCopy.x + offset, y: elToCopy.y + offset
    };
    insertElementUnderTemplates(newElement);
    setSelectedIds([newElement.id]);
  };

  const handleCropPointerDown = (e, el, handle) => {
    if (activePointers.current.size > 1 || wasMultiTouchRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
    setDragAction({
      type: 'crop',
      elementId: el.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origVis: getVisualCrop(el),
      elWidth: el.width,
      elHeight: el.height,
      rotation: el.rotation || 0,
      pointerId: e.pointerId,
      target: e.target,
    });
  };

  const handlePointerDown = (e, id, type = 'move', direction = null) => {
    if (activeTool === 'pan' || activeTool === 'draw' || activePointers.current.size > 1 || wasMultiTouchRef.current) return;
    e.stopPropagation();
    try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
    
    const clickedEl = elements.find(el => el.id === id);
    if (clickedEl?.locked || clickedEl?.isTemplate) {
      setSelectedIds([]);
      return;
    }
    
    let targetIds = selectedIds.includes(id) ? selectedIds : [id];
    if (e.shiftKey) {
      targetIds = selectedIds.includes(id) ? selectedIds.filter(sid => sid !== id) : [...selectedIds, id];
    }
    setSelectedIds(targetIds);
    if (!menuState.props) toggleMenu('props');
    
    const selEls = elements.filter(el => targetIds.includes(el.id) && !el.hidden && !el.isTemplate && !el.locked);
    const activeTargetIds = selEls.map(el => el.id);
    const boundsList = selEls.map(el => (activeTargetIds.length > 1 ? getElementRotatedBounds(el) : { minX: el.x, minY: el.y, maxX: el.x + el.width, maxY: el.y + el.height }));
    const minX = Math.min(...boundsList.map(b => b.minX));
    const minY = Math.min(...boundsList.map(b => b.minY));
    const maxX = Math.max(...boundsList.map(b => b.maxX));
    const maxY = Math.max(...boundsList.map(b => b.maxY));
    const origBox = { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };

    const origPositions = {};
    selEls.forEach(el => {
      origPositions[el.id] = { 
        x: el.x, y: el.y, w: el.width, h: el.height, rot: el.rotation || 0, 
        fontSize: el.fontSize || 32,
        scaleX: el.scaleX !== undefined ? el.scaleX : 1,
        scaleY: el.scaleY !== undefined ? el.scaleY : 1,
        letterSpacing: el.letterSpacing || 0,
        lineHeight: el.lineHeight || 1.2,
        relX: (el.x - origBox.x) / origBox.w,
        relY: (el.y - origBox.y) / origBox.h,
        relW: el.width / origBox.w,
        relH: el.height / origBox.h
      };
    });

    dragStartElementsRef.current = JSON.parse(JSON.stringify(elements));
    setDragAction({ type, direction, startX: e.clientX, startY: e.clientY, origBox, origPositions, pointerId: e.pointerId, target: e.target });
  };

  const handleContainerPointerDown = (e) => {
    setActiveTooltip(null);
    setIsMobileHeaderMenuOpen(false);
    if (activePointers.current.size > 1 || wasMultiTouchRef.current) return;

    if (croppingId && (e.target === containerRef.current || e.target === canvasRef.current || e.target.id === 'design-artboard')) {
      finishCropping(true);
    }

    if (e.target === containerRef.current || e.target === canvasRef.current || e.target.id === 'design-artboard') {
      setSelectedIds([]);
      setEditingTextId(null);
    }

    if (activeTool === 'pan' || (e.button === 1) || e.altKey) { 
      e.preventDefault();
      setDragAction({ type: 'pan', startX: e.clientX, startY: e.clientY, origPanX: panOffset.x, origPanY: panOffset.y });
      return;
    } else if (activeTool === 'draw') {
      e.preventDefault();
      setSelectedIds([]);
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoomLevel;
      const y = (e.clientY - rect.top) / zoomLevel;
      dragStartElementsRef.current = JSON.parse(JSON.stringify(elements));
      setDragAction({ type: 'drawing', points: [{x, y}] });
      return;
    } else if (activeTool === 'select' && !e.shiftKey && (e.target === containerRef.current || e.target === canvasRef.current || e.target.id === 'design-artboard')) {
      e.preventDefault();
      setSelectedIds([]);
      const rect = canvasRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoomLevel;
      const y = (e.clientY - rect.top) / zoomLevel;
      setSelectionBox({ startX: x, startY: y, endX: x, endY: y });
    }
    setShowShapeMenu(false);
  };

  const handlePointerMove = (e) => {
    if (activePointers.current.size >= 2 || wasMultiTouchRef.current) return;

    if (selectionBox) {
      const rect = canvasRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoomLevel;
      const y = (e.clientY - rect.top) / zoomLevel;
      setSelectionBox(prev => ({ ...prev, endX: x, endY: y }));
      
      const minX = Math.min(selectionBox.startX, x);
      const maxX = Math.max(selectionBox.startX, x);
      const minY = Math.min(selectionBox.startY, y);
      const maxY = Math.max(selectionBox.startY, y);
      
      const newSelected = elements.filter(el => {
          if (el.locked || el.isTemplate || el.hidden) return false;
          const b = getElementRotatedBounds(el);
          return (b.minX < maxX && b.maxX > minX && b.minY < maxY && b.maxY > minY);
      }).map(el => el.id);
      
      setSelectedIds(newSelected);
      return;
    }

    if (!dragAction) return;

    if (dragAction.type === 'pan') {
      setPanOffset({ x: dragAction.origPanX + (e.clientX - dragAction.startX), y: dragAction.origPanY + (e.clientY - dragAction.startY) });
      return;
    }

    if (dragAction.type === 'drawing') {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoomLevel;
      const y = (e.clientY - rect.top) / zoomLevel;
      setDragAction(prev => ({ ...prev, points: [...prev.points, {x, y}] }));
      return;
    }

    if (dragAction.type === 'crop') {
      const dx = (e.clientX - dragAction.startX) / zoomLevel;
      const dy = (e.clientY - dragAction.startY) / zoomLevel;
      const rad = -(dragAction.rotation * Math.PI) / 180;
      const localDx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const localDy = dx * Math.sin(rad) + dy * Math.cos(rad);

      const dPctX = (localDx / Math.max(1, dragAction.elWidth)) * 100;
      const dPctY = (localDy / Math.max(1, dragAction.elHeight)) * 100;
      const MIN_CROP = 5;
      const { visL: oL, visR: oR, visT: oT, visB: oB } = dragAction.origVis;

      let visL = oL, visR = oR, visT = oT, visB = oB;

      if (dragAction.handle === 'move') {
        const spanW = 100 - oL - oR;
        const spanH = 100 - oT - oB;
        visL = Math.max(0, Math.min(100 - spanW, oL + dPctX));
        visR = 100 - spanW - visL;
        visT = Math.max(0, Math.min(100 - spanH, oT + dPctY));
        visB = 100 - spanH - visT;
      } else {
        if (dragAction.handle.includes('w')) {
          visL = Math.max(0, Math.min(100 - oR - MIN_CROP, oL + dPctX));
        }
        if (dragAction.handle.includes('e')) {
          visR = Math.max(0, Math.min(100 - oL - MIN_CROP, oR - dPctX));
        }
        if (dragAction.handle.includes('n')) {
          visT = Math.max(0, Math.min(100 - oB - MIN_CROP, oT + dPctY));
        }
        if (dragAction.handle.includes('s')) {
          visB = Math.max(0, Math.min(100 - oT - MIN_CROP, oB - dPctY));
        }

        if (cropAspect !== 'free') {
          const [rw, rh] = cropAspect.split(':').map(Number);
          const targetRatio = rw / rh;
          const availW = 100 - visL - visR;
          const availH = 100 - visT - visB;
          const pxW = (availW / 100) * dragAction.elWidth;
          const pxH = (availH / 100) * dragAction.elHeight;

          if (pxW / Math.max(1, pxH) > targetRatio) {
            const desiredPctW = ((pxH * targetRatio) / dragAction.elWidth) * 100;
            if (dragAction.handle.includes('w')) visL = 100 - visR - desiredPctW;
            else if (dragAction.handle.includes('e')) visR = 100 - visL - desiredPctW;
            else {
              const mid = (visL + (100 - visR)) / 2;
              visL = Math.max(0, mid - desiredPctW / 2);
              visR = Math.max(0, 100 - (visL + desiredPctW));
            }
          } else {
            const desiredPctH = ((pxW / targetRatio) / dragAction.elHeight) * 100;
            if (dragAction.handle.includes('n')) visT = 100 - visB - desiredPctH;
            else if (dragAction.handle.includes('s')) visB = 100 - visT - desiredPctH;
            else {
              const mid = (visT + (100 - visB)) / 2;
              visT = Math.max(0, mid - desiredPctH / 2);
              visB = Math.max(0, 100 - (visT + desiredPctH));
            }
          }
        }
      }

      setElements(prev => prev.map(el => {
        if (el.id !== dragAction.elementId) return el;
        return { ...el, ...visualToStoredCrop(el, { visL, visR, visT, visB }) };
      }));
      return;
    }

    if (selectedIds.length === 0) return;
    
    const dx = (e.clientX - dragAction.startX) / zoomLevel;
    const dy = (e.clientY - dragAction.startY) / zoomLevel;
    const activeIds = dragAction.origPositions ? Object.keys(dragAction.origPositions) : [];
    const activeIdSet = new Set(activeIds);
    const snapThreshold = SNAP_THRESHOLD_PX / zoomLevel;

    let moveDx = dx;
    let moveDy = dy;
    let nextGuides = [];

    if (dragAction.type === 'move' && activeIds.length > 0) {
      const movingEls = elements.filter(el => activeIdSet.has(el.id));
      const canAlignMove = movingEls.length > 0 && movingEls.every(el => ALIGNABLE_TYPES.has(el.type));

      if (canAlignMove) {
        const origBoundsList = movingEls.map(el => {
          const orig = dragAction.origPositions[el.id];
          return getElementRotatedBounds({ ...el, x: orig.x, y: orig.y, width: orig.w, height: orig.h });
        });
        const propMinX = Math.min(...origBoundsList.map(b => b.minX)) + dx;
        const propMaxX = Math.max(...origBoundsList.map(b => b.maxX)) + dx;
        const propCenterX = (propMinX + propMaxX) / 2;
        const propMinY = Math.min(...origBoundsList.map(b => b.minY)) + dy;
        const propMaxY = Math.max(...origBoundsList.map(b => b.maxY)) + dy;
        const propCenterY = (propMinY + propMaxY) / 2;

        const { xTargets, yTargets } = getSnapTargets(activeIdSet);
        const activeXPoints = [propMinX, propCenterX, propMaxX];
        const activeYPoints = [propMinY, propCenterY, propMaxY];

        let bestSnapDx = null;
        let minAbsDx = snapThreshold;
        for (const ax of activeXPoints) {
          for (const target of xTargets) {
            const diff = target.value - ax;
            if (Math.abs(diff) <= minAbsDx) {
              minAbsDx = Math.abs(diff);
              bestSnapDx = diff;
            }
          }
        }

        let bestSnapDy = null;
        let minAbsDy = snapThreshold;
        for (const ay of activeYPoints) {
          for (const target of yTargets) {
            const diff = target.value - ay;
            if (Math.abs(diff) <= minAbsDy) {
              minAbsDy = Math.abs(diff);
              bestSnapDy = diff;
            }
          }
        }

        const appliedSnapDx = bestSnapDx !== null ? bestSnapDx : 0;
        const appliedSnapDy = bestSnapDy !== null ? bestSnapDy : 0;
        moveDx = dx + appliedSnapDx;
        moveDy = dy + appliedSnapDy;

        const snappedMinX = propMinX + appliedSnapDx;
        const snappedMaxX = propMaxX + appliedSnapDx;
        const snappedCenterX = (snappedMinX + snappedMaxX) / 2;
        const snappedMinY = propMinY + appliedSnapDy;
        const snappedMaxY = propMaxY + appliedSnapDy;
        const snappedCenterY = (snappedMinY + snappedMaxY) / 2;

        if (bestSnapDx !== null) {
          const snappedXs = [snappedMinX, snappedCenterX, snappedMaxX];
          for (const target of xTargets) {
            if (snappedXs.some(sx => Math.abs(sx - target.value) < 0.5)) {
              nextGuides.push({
                orientation: 'vertical',
                position: target.value,
                start: target.isArtboard ? 0 : Math.min(snappedMinY, target.refMin),
                end: target.isArtboard ? canvasSize.height : Math.max(snappedMaxY, target.refMax),
                isArtboard: target.isArtboard,
              });
            }
          }
        }

        if (bestSnapDy !== null) {
          const snappedYs = [snappedMinY, snappedCenterY, snappedMaxY];
          for (const target of yTargets) {
            if (snappedYs.some(sy => Math.abs(sy - target.value) < 0.5)) {
              nextGuides.push({
                orientation: 'horizontal',
                position: target.value,
                start: target.isArtboard ? 0 : Math.min(snappedMinX, target.refMin),
                end: target.isArtboard ? canvasSize.width : Math.max(snappedMaxX, target.refMax),
                isArtboard: target.isArtboard,
              });
            }
          }
        }
      }
    }
    
    setElements(elements.map(el => {
      if (dragAction.origPositions && dragAction.origPositions[el.id]) {
        const orig = dragAction.origPositions[el.id];
        
        if (dragAction.type === 'move') {
          return { ...el, x: orig.x + moveDx, y: orig.y + moveDy };
        } else if (dragAction.type === 'resize') {
          const isCorner = ['nw', 'ne', 'sw', 'se'].includes(dragAction.direction);

          if (activeIds.length > 1) {
            let newBoxW = dragAction.origBox.w;
            let newBoxH = dragAction.origBox.h;
            let dw = 0; let dh = 0;
            let newBoxX = dragAction.origBox.x;
            let newBoxY = dragAction.origBox.y;

            if (dragAction.direction.includes('e')) { dw = dx; newBoxW += dw; }
            if (dragAction.direction.includes('w')) { dw = -dx; newBoxW += dw; newBoxX -= dw; }
            if (dragAction.direction.includes('s')) { dh = dy; newBoxH += dh; }
            if (dragAction.direction.includes('n')) { dh = -dy; newBoxH += dh; newBoxY -= dy; }

            const MIN_SIZE = 12;
            const MIN_TEXT_SCALE = 0.05;
            const selectedTextOrigs = Object.entries(dragAction.origPositions)
              .filter(([id]) => elements.find(item => item.id === id)?.type === 'text')
              .map(([, pos]) => pos);

            let minBoxW = MIN_SIZE;
            let minBoxH = MIN_SIZE;
            if (!isCorner && selectedTextOrigs.length > 0) {
              for (const tOrig of selectedTextOrigs) {
                const rad = ((tOrig.rot || 0) * Math.PI) / 180;
                const absCos = Math.abs(Math.cos(rad));
                const absSin = Math.abs(Math.sin(rad));
                if (absCos > 0.1) {
                  minBoxW = Math.max(minBoxW, dragAction.origBox.w * (MIN_TEXT_SCALE / ((tOrig.scaleX || 1) * absCos)));
                  minBoxH = Math.max(minBoxH, dragAction.origBox.h * (MIN_TEXT_SCALE / ((tOrig.scaleY || 1) * absCos)));
                }
                if (absSin > 0.1) {
                  minBoxW = Math.max(minBoxW, dragAction.origBox.w * (MIN_TEXT_SCALE / ((tOrig.scaleY || 1) * absSin)));
                  minBoxH = Math.max(minBoxH, dragAction.origBox.h * (MIN_TEXT_SCALE / ((tOrig.scaleX || 1) * absSin)));
                }
              }
              minBoxW = Math.min(minBoxW, Math.max(MIN_SIZE, dragAction.origBox.w));
              minBoxH = Math.min(minBoxH, Math.max(MIN_SIZE, dragAction.origBox.h));
            }

            if (newBoxW < minBoxW) {
              if (dragAction.direction.includes('w')) newBoxX -= (minBoxW - newBoxW);
              newBoxW = minBoxW;
            }
            if (newBoxH < minBoxH) {
              if (dragAction.direction.includes('n')) newBoxY -= (minBoxH - newBoxH);
              newBoxH = minBoxH;
            }

            if (isCorner) {
              const diagDenom = dragAction.origBox.w * dragAction.origBox.w + dragAction.origBox.h * dragAction.origBox.h;
              const rawScale = 1 + ((dw * dragAction.origBox.w + dh * dragAction.origBox.h) / Math.max(1, diagDenom));
              const minScale = Math.max(MIN_SIZE / dragAction.origBox.w, MIN_SIZE / dragAction.origBox.h);
              const scale = Math.max(minScale, rawScale);
              newBoxW = dragAction.origBox.w * scale;
              newBoxH = dragAction.origBox.h * scale;

              newBoxX = dragAction.origBox.x;
              newBoxY = dragAction.origBox.y;
              if (dragAction.direction.includes('w')) {
                newBoxX = dragAction.origBox.x + (dragAction.origBox.w - newBoxW);
              }
              if (dragAction.direction.includes('n')) {
                newBoxY = dragAction.origBox.y + (dragAction.origBox.h - newBoxH);
              }
            }

            const scaleX = newBoxW / dragAction.origBox.w;
            const scaleY = newBoxH / dragAction.origBox.h;

            const rad = ((orig.rot || 0) * Math.PI) / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            const localScaleX = isCorner ? scaleX : Math.hypot(scaleX * cos, scaleY * sin);
            const localScaleY = isCorner ? scaleY : Math.hypot(scaleX * sin, scaleY * cos);

            let actualW = orig.w * localScaleX;
            let actualH = orig.h * localScaleY;
            let nextTextProps = null;

            if (el.type === 'text') {
              const origScaleX = orig.scaleX !== undefined ? orig.scaleX : 1;
              const origScaleY = orig.scaleY !== undefined ? orig.scaleY : 1;

              if (isCorner) {
                const newFontSize = Math.min(1296, Math.max(4, orig.fontSize * scaleX));
                const dims = calculateTextDimensions(
                  el.text,
                  newFontSize,
                  el.fontFamily,
                  el.lineHeight || 1.2,
                  el.letterSpacing || 0,
                  el.vertical,
                  el.listType
                );
                actualW = dims.width * origScaleX;
                actualH = dims.height * origScaleY;
                nextTextProps = { fontSize: newFontSize, scaleX: origScaleX, scaleY: origScaleY };
              } else {
                const newScaleX = Math.max(MIN_TEXT_SCALE, origScaleX * localScaleX);
                const newScaleY = Math.max(MIN_TEXT_SCALE, origScaleY * localScaleY);
                const baseW = orig.w / Math.max(0.01, origScaleX);
                const baseH = orig.h / Math.max(0.01, origScaleY);
                actualW = baseW * newScaleX;
                actualH = baseH * newScaleY;
                nextTextProps = { scaleX: newScaleX, scaleY: newScaleY };
              }
            }

            const origCx = orig.x + orig.w / 2;
            const origCy = orig.y + orig.h / 2;
            const newCx = newBoxX + (origCx - dragAction.origBox.x) * scaleX;
            const newCy = newBoxY + (origCy - dragAction.origBox.y) * scaleY;
            const newX = newCx - actualW / 2;
            const newY = newCy - actualH / 2;

            if (el.type === 'text' && nextTextProps) {
              return { ...el, ...nextTextProps, width: actualW, height: actualH, x: newX, y: newY };
            }
            return { ...el, width: actualW, height: actualH, x: newX, y: newY };
          } else {
            const angleRad = (orig.rot || 0) * (Math.PI / 180);
            const localDx = dx * Math.cos(-angleRad) - dy * Math.sin(-angleRad);
            const localDy = dx * Math.sin(-angleRad) + dy * Math.cos(-angleRad);

            let newW = orig.w; 
            let newH = orig.h;
            let dw = 0; let dh = 0;

            if (dragAction.direction.includes('e')) { dw = localDx; newW += dw; }
            if (dragAction.direction.includes('w')) { dw = -localDx; newW += dw; }
            if (dragAction.direction.includes('s')) { dh = localDy; newH += dh; }
            if (dragAction.direction.includes('n')) { dh = -localDy; newH += dh; }

            const MIN_SIZE = 12;
            const MIN_TEXT_SCALE = 0.05;

            if (isCorner) {
              const diagDenom = orig.w * orig.w + orig.h * orig.h;
              const rawScale = 1 + ((dw * orig.w + dh * orig.h) / Math.max(1, diagDenom));
              const minScale = Math.max(MIN_SIZE / orig.w, MIN_SIZE / orig.h);
              const scale = Math.max(minScale, rawScale);
              newW = orig.w * scale;
              newH = orig.h * scale;
              dw = newW - orig.w;
              dh = newH - orig.h;
            } else if (el.type === 'text') {
              if (dragAction.direction === 'e' || dragAction.direction === 'w') {
                newH = orig.h;
                dh = 0;
              } else if (dragAction.direction === 'n' || dragAction.direction === 's') {
                newW = orig.w;
                dw = 0;
              }
            }

            if (newW < MIN_SIZE) { dw += (MIN_SIZE - newW); newW = MIN_SIZE; }
            if (newH < MIN_SIZE) { dh += (MIN_SIZE - newH); newH = MIN_SIZE; }

            const computeAnchoredPosition = (finalW, finalH) => {
              const finalDw = finalW - orig.w;
              const finalDh = finalH - orig.h;
              let localCxShift = 0;
              let localCyShift = 0;
              if (dragAction.direction.includes('e')) localCxShift = finalDw / 2;
              if (dragAction.direction.includes('w')) localCxShift = -finalDw / 2;
              if (dragAction.direction.includes('s')) localCyShift = finalDh / 2;
              if (dragAction.direction.includes('n')) localCyShift = -finalDh / 2;

              const globalCxShift = localCxShift * Math.cos(angleRad) - localCyShift * Math.sin(angleRad);
              const globalCyShift = localCxShift * Math.sin(angleRad) + localCyShift * Math.cos(angleRad);

              const origCx = orig.x + orig.w / 2;
              const origCy = orig.y + orig.h / 2;
              return {
                x: (origCx + globalCxShift) - finalW / 2,
                y: (origCy + globalCyShift) - finalH / 2
              };
            };

            const isUnrotated = (orig.rot || 0) % 360 === 0;
            const hasE = dragAction.direction.includes('e');
            const hasW = dragAction.direction.includes('w');
            const hasS = dragAction.direction.includes('s');
            const hasN = dragAction.direction.includes('n');

            const emitResizeGuides = (finalX, finalY, finalW, finalH, xTargets, yTargets) => {
              const activeEdgesX = [];
              if (hasE) activeEdgesX.push(finalX + finalW);
              if (hasW) activeEdgesX.push(finalX);

              const activeEdgesY = [];
              if (hasS) activeEdgesY.push(finalY + finalH);
              if (hasN) activeEdgesY.push(finalY);

              for (const t of xTargets) {
                if (activeEdgesX.some(ex => Math.abs(ex - t.value) < 0.5)) {
                  nextGuides.push({
                    orientation: 'vertical',
                    position: t.value,
                    start: t.isArtboard ? 0 : Math.min(finalY, t.refMin),
                    end: t.isArtboard ? canvasSize.height : Math.max(finalY + finalH, t.refMax),
                    isArtboard: t.isArtboard,
                  });
                }
              }

              for (const t of yTargets) {
                if (activeEdgesY.some(ey => Math.abs(ey - t.value) < 0.5)) {
                  nextGuides.push({
                    orientation: 'horizontal',
                    position: t.value,
                    start: t.isArtboard ? 0 : Math.min(finalX, t.refMin),
                    end: t.isArtboard ? canvasSize.width : Math.max(finalX + finalW, t.refMax),
                    isArtboard: t.isArtboard,
                  });
                }
              }
            };

            if (el.type === 'text') {
              const origScaleX = orig.scaleX !== undefined ? orig.scaleX : 1;
              const origScaleY = orig.scaleY !== undefined ? orig.scaleY : 1;
              const baseW = orig.w / Math.max(0.01, origScaleX);
              const baseH = orig.h / Math.max(0.01, origScaleY);

              if (isCorner) {
                let scale = newW / orig.w;
                let newFontSize = Math.min(1296, Math.max(4, Number((orig.fontSize * scale).toFixed(2))));
                let dims = calculateTextDimensions(
                  el.text,
                  newFontSize,
                  el.fontFamily,
                  el.lineHeight || 1.2,
                  el.letterSpacing || 0,
                  el.vertical,
                  el.listType
                );
                let finalW = dims.width * origScaleX;
                let finalH = dims.height * origScaleY;
                let pos = computeAnchoredPosition(finalW, finalH);

                if (isUnrotated) {
                  const { xTargets, yTargets } = getSnapTargets(activeIdSet);
                  const movingX = hasE ? (pos.x + finalW) : pos.x;
                  const movingY = hasS ? (pos.y + finalH) : pos.y;
                  const fixedX = hasE ? orig.x : (orig.x + orig.w);
                  const fixedY = hasS ? orig.y : (orig.y + orig.h);
                  const minScale = Math.max(MIN_SIZE / orig.w, MIN_SIZE / orig.h);

                  let bestX = null;
                  let distX = snapThreshold;
                  for (const t of xTargets) {
                    const candW = hasE ? (t.value - fixedX) : (fixedX - t.value);
                    const d = Math.abs(t.value - movingX);
                    if (d <= distX && candW >= MIN_SIZE) {
                      distX = d;
                      bestX = t;
                    }
                  }

                  let bestY = null;
                  let distY = snapThreshold;
                  for (const t of yTargets) {
                    const candH = hasS ? (t.value - fixedY) : (fixedY - t.value);
                    const d = Math.abs(t.value - movingY);
                    if (d <= distY && candH >= MIN_SIZE) {
                      distY = d;
                      bestY = t;
                    }
                  }

                  if (bestX || bestY) {
                    let snappedScale;
                    if (bestX && (!bestY || distX <= distY)) {
                      const candW = hasE ? (bestX.value - fixedX) : (fixedX - bestX.value);
                      snappedScale = Math.max(minScale, candW / orig.w);
                    } else {
                      const candH = hasS ? (bestY.value - fixedY) : (fixedY - bestY.value);
                      snappedScale = Math.max(minScale, candH / orig.h);
                    }
                    newFontSize = Math.min(1296, Math.max(4, orig.fontSize * snappedScale));
                    dims = calculateTextDimensions(
                      el.text,
                      newFontSize,
                      el.fontFamily,
                      el.lineHeight || 1.2,
                      el.letterSpacing || 0,
                      el.vertical,
                      el.listType
                    );
                    finalW = dims.width * origScaleX;
                    finalH = dims.height * origScaleY;
                    pos = computeAnchoredPosition(finalW, finalH);
                  }

                  emitResizeGuides(pos.x, pos.y, finalW, finalH, xTargets, yTargets);
                }

                return { ...el, fontSize: newFontSize, scaleX: origScaleX, scaleY: origScaleY, width: finalW, height: finalH, x: pos.x, y: pos.y };
              } else if (dragAction.direction === 'n' || dragAction.direction === 's') {
                let scaleYFactor = newH / orig.h;
                let newScaleY = Math.max(MIN_TEXT_SCALE, origScaleY * scaleYFactor);
                let finalW = baseW * origScaleX;
                let finalH = baseH * newScaleY;
                let pos = computeAnchoredPosition(finalW, finalH);

                if (isUnrotated) {
                  const { xTargets, yTargets } = getSnapTargets(activeIdSet);
                  if (hasS) {
                    let bestY = null;
                    let minDist = snapThreshold;
                    for (const t of yTargets) {
                      const d = Math.abs(t.value - (pos.y + finalH));
                      if (d <= minDist && (t.value - pos.y) >= MIN_SIZE) {
                        minDist = d;
                        bestY = t;
                      }
                    }
                    if (bestY) {
                      const targetH = bestY.value - pos.y;
                      newScaleY = Math.max(MIN_TEXT_SCALE, targetH / Math.max(0.01, baseH));
                      finalH = baseH * newScaleY;
                      pos = computeAnchoredPosition(finalW, finalH);
                    }
                  } else if (hasN) {
                    const origBottom = orig.y + orig.h;
                    let bestY = null;
                    let minDist = snapThreshold;
                    for (const t of yTargets) {
                      const d = Math.abs(t.value - pos.y);
                      if (d <= minDist && (origBottom - t.value) >= MIN_SIZE) {
                        minDist = d;
                        bestY = t;
                      }
                    }
                    if (bestY) {
                      const targetH = origBottom - bestY.value;
                      newScaleY = Math.max(MIN_TEXT_SCALE, targetH / Math.max(0.01, baseH));
                      finalH = baseH * newScaleY;
                      pos = computeAnchoredPosition(finalW, finalH);
                    }
                  }
                  emitResizeGuides(pos.x, pos.y, finalW, finalH, xTargets, yTargets);
                }

                return { ...el, scaleY: newScaleY, width: finalW, height: finalH, x: pos.x, y: pos.y };
              } else if (dragAction.direction === 'e' || dragAction.direction === 'w') {
                let scaleXFactor = newW / orig.w;
                let newScaleX = Math.max(MIN_TEXT_SCALE, origScaleX * scaleXFactor);
                let finalW = baseW * newScaleX;
                let finalH = baseH * origScaleY;
                let pos = computeAnchoredPosition(finalW, finalH);

                if (isUnrotated) {
                  const { xTargets, yTargets } = getSnapTargets(activeIdSet);
                  if (hasE) {
                    let bestX = null;
                    let minDist = snapThreshold;
                    for (const t of xTargets) {
                      const d = Math.abs(t.value - (pos.x + finalW));
                      if (d <= minDist && (t.value - pos.x) >= MIN_SIZE) {
                        minDist = d;
                        bestX = t;
                      }
                    }
                    if (bestX) {
                      const targetW = bestX.value - pos.x;
                      newScaleX = Math.max(MIN_TEXT_SCALE, targetW / Math.max(0.01, baseW));
                      finalW = baseW * newScaleX;
                      pos = computeAnchoredPosition(finalW, finalH);
                    }
                  } else if (hasW) {
                    const origRight = orig.x + orig.w;
                    let bestX = null;
                    let minDist = snapThreshold;
                    for (const t of xTargets) {
                      const d = Math.abs(t.value - pos.x);
                      if (d <= minDist && (origRight - t.value) >= MIN_SIZE) {
                        minDist = d;
                        bestX = t;
                      }
                    }
                    if (bestX) {
                      const targetW = origRight - bestX.value;
                      newScaleX = Math.max(MIN_TEXT_SCALE, targetW / Math.max(0.01, baseW));
                      finalW = baseW * newScaleX;
                      pos = computeAnchoredPosition(finalW, finalH);
                    }
                  }
                  emitResizeGuides(pos.x, pos.y, finalW, finalH, xTargets, yTargets);
                }

                return { ...el, scaleX: newScaleX, width: finalW, height: finalH, x: pos.x, y: pos.y };
              }
            }

            let pos = computeAnchoredPosition(newW, newH);

            if (ALIGNABLE_TYPES.has(el.type) && isUnrotated) {
              const { xTargets, yTargets } = getSnapTargets(activeIdSet);

              if (!isCorner) {
                if (hasE) {
                  let bestX = null;
                  let minDist = snapThreshold;
                  for (const t of xTargets) {
                    const d = Math.abs(t.value - (pos.x + newW));
                    if (d <= minDist && (t.value - pos.x) >= MIN_SIZE) {
                      minDist = d;
                      bestX = t;
                    }
                  }
                  if (bestX) newW = bestX.value - pos.x;
                } else if (hasW) {
                  const origRight = orig.x + orig.w;
                  let bestX = null;
                  let minDist = snapThreshold;
                  for (const t of xTargets) {
                    const d = Math.abs(t.value - pos.x);
                    if (d <= minDist && (origRight - t.value) >= MIN_SIZE) {
                      minDist = d;
                      bestX = t;
                    }
                  }
                  if (bestX) newW = origRight - bestX.value;
                }

                if (hasS) {
                  let bestY = null;
                  let minDist = snapThreshold;
                  for (const t of yTargets) {
                    const d = Math.abs(t.value - (pos.y + newH));
                    if (d <= minDist && (t.value - pos.y) >= MIN_SIZE) {
                      minDist = d;
                      bestY = t;
                    }
                  }
                  if (bestY) newH = bestY.value - pos.y;
                } else if (hasN) {
                  const origBottom = orig.y + orig.h;
                  let bestY = null;
                  let minDist = snapThreshold;
                  for (const t of yTargets) {
                    const d = Math.abs(t.value - pos.y);
                    if (d <= minDist && (origBottom - t.value) >= MIN_SIZE) {
                      minDist = d;
                      bestY = t;
                    }
                  }
                  if (bestY) newH = origBottom - bestY.value;
                }

                pos = computeAnchoredPosition(newW, newH);
              } else {
                const movingX = hasE ? (pos.x + newW) : pos.x;
                const movingY = hasS ? (pos.y + newH) : pos.y;
                const fixedX = hasE ? orig.x : (orig.x + orig.w);
                const fixedY = hasS ? orig.y : (orig.y + orig.h);
                const minScale = Math.max(MIN_SIZE / orig.w, MIN_SIZE / orig.h);

                let bestX = null;
                let distX = snapThreshold;
                for (const t of xTargets) {
                  const candW = hasE ? (t.value - fixedX) : (fixedX - t.value);
                  const d = Math.abs(t.value - movingX);
                  if (d <= distX && candW >= MIN_SIZE) {
                    distX = d;
                    bestX = t;
                  }
                }

                let bestY = null;
                let distY = snapThreshold;
                for (const t of yTargets) {
                  const candH = hasS ? (t.value - fixedY) : (fixedY - t.value);
                  const d = Math.abs(t.value - movingY);
                  if (d <= distY && candH >= MIN_SIZE) {
                    distY = d;
                    bestY = t;
                  }
                }

                if (bestX || bestY) {
                  let snappedScale;
                  if (bestX && (!bestY || distX <= distY)) {
                    const candW = hasE ? (bestX.value - fixedX) : (fixedX - bestX.value);
                    snappedScale = Math.max(minScale, candW / orig.w);
                  } else {
                    const candH = hasS ? (bestY.value - fixedY) : (fixedY - bestY.value);
                    snappedScale = Math.max(minScale, candH / orig.h);
                  }
                  newW = orig.w * snappedScale;
                  newH = orig.h * snappedScale;
                  pos = computeAnchoredPosition(newW, newH);
                }
              }

              emitResizeGuides(pos.x, pos.y, newW, newH, xTargets, yTargets);
            }

            return { ...el, width: newW, height: newH, x: pos.x, y: pos.y };
          }
        } else if (dragAction.type === 'rotate' && activeIds.length === 1) {
          if (canvasRef.current) {
            const rect = canvasRef.current.getBoundingClientRect();
            const centerXScreen = rect.left + (orig.x + orig.w / 2) * zoomLevel;
            const centerYScreen = rect.top + (orig.y + orig.h / 2) * zoomLevel;
            const radians = Math.atan2(e.clientY - centerYScreen, e.clientX - centerXScreen);
            let angle = Math.round(radians * (180 / Math.PI) + 90);
            return { ...el, rotation: (angle + 360) % 360 };
          }
        }
      }
      return el;
    }));

    setAlignmentGuides(mergeGuides(nextGuides));
  };

  const handlePointerUp = () => {
    if (selectionBox) setSelectionBox(null);
    setAlignmentGuides([]);

    let hasChanges = false;
    
    if (dragAction?.type === 'drawing') {
      const points = dragAction.points;
      if (points.length > 1) {
        const xs = points.map(p => p.x); const ys = points.map(p => p.y);
        const minX = Math.min(...xs); const maxX = Math.max(...xs);
        const minY = Math.min(...ys); const maxY = Math.max(...ys);
        const width = Math.max(maxX - minX, 1);
        const height = Math.max(maxY - minY, 1);
        const relPoints = points.map(p => ({ x: p.x - minX, y: p.y - minY }));
        const activeCount = elements.filter(el => !el.isTemplate).length;

        const newElement = {
          id: generateId(), type: 'drawing', points: relPoints,
          stroke: drawSettings.color, strokeWidth: drawSettings.width, opacity: drawSettings.opacity,
          x: minX, y: minY, width, height, origWidth: width, origHeight: height,
          rotation: 0, locked: false, hidden: false, isTemplate: false,
          name: `Drawing ${activeCount + 1}`, flipX: false, flipY: false, scaleX: 1, scaleY: 1
        };
        const newElements = (() => {
          const templates = elements.filter(el => el.isTemplate);
          const others = elements.filter(el => !el.isTemplate);
          return [...others, newElement, ...templates];
        })();
        setElements(newElements);
        hasChanges = true;
      }
    } else if (dragAction && ['move', 'resize', 'rotate'].includes(dragAction.type)) {
        hasChanges = true;
    }

    if (hasChanges && dragStartElementsRef.current) {
        setHistory(prev => {
            const next = prev.slice(0, historyIndex + 1);
            next.push(JSON.parse(JSON.stringify(elements)));
            if (next.length > 50) next.shift();
            return next;
        });
        setHistoryIndex(prev => Math.min(prev + 1, 50));
        dragStartElementsRef.current = null;
    }

    if (dragAction?.target && dragAction?.pointerId) {
      try { dragAction.target.releasePointerCapture(dragAction.pointerId); } catch (err) {}
    }
    setDragAction(null);
  };

  const handleWheel = (e) => setPanOffset(prev => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));

  const handleFitToScreen = () => {
    if (containerRef.current) {
      const containerW = Math.max(100, containerRef.current.clientWidth - 80);
      const containerH = Math.max(100, containerRef.current.clientHeight - 80);
      const scaleX = containerW / canvasSize.width;
      const scaleY = containerH / canvasSize.height;
      setZoomLevel(Math.max(0.05, Math.min(scaleX, scaleY, 1.5)));
      setPanOffset({ x: 0, y: 0 });
    }
  };

  const renderShapeSvg = (shapeType, fill) => {
    switch (shapeType) {
      case 'rect': return <div className="w-full h-full" style={{ backgroundColor: fill }} />;
      case 'circle': return <div className="w-full h-full rounded-full" style={{ backgroundColor: fill }} />;
      case 'star': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill={fill} className="w-full h-full"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>;
      case 'triangle': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill={fill} className="w-full h-full"><polygon points="12 2 22 21 2 21" /></svg>;
      case 'cross': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill={fill} className="w-full h-full"><path d="M19 10h-5V5h-4v5H5v4h5v5h4v-5h5v-4z" /></svg>;
      case 'arrow': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill={fill} className="w-full h-full"><path d="M5 13h11.586l-5.293 5.293 1.414 1.414L20.414 12l-7.707-7.707-1.414 1.414L16.586 11H5v2z" /></svg>;
      case 'phone': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill={fill} className="w-full h-full"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/></svg>;
      case 'pin': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill="none" stroke={fill} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>;
      case 'sun': return <svg viewBox="0 0 24 24" preserveAspectRatio="none" fill={fill} className="w-full h-full"><circle cx="12" cy="12" r="5" /><path d="M12 1v2m0 18v2M4.22 4.22l1.42 1.42m12.72 12.72l1.42 1.42M1 12h2m18 0h2M4.22 19.78l1.42-1.42m12.72-12.72l1.42-1.42" stroke={fill} strokeWidth="2" strokeLinecap="round" /></svg>;
      default: return <div className="w-full h-full" style={{ backgroundColor: fill }} />;
    }
  };

  const nonTemplateElements = elements.filter(el => !el.isTemplate);
  const selectedElement = selectedIds.length === 1 ? elements.find((el) => el.id === selectedIds[0]) : null;
  const selectedElementStackIdx = selectedElement ? nonTemplateElements.findIndex(el => el.id === selectedElement.id) : -1;
  const canMoveForward = selectedElementStackIdx !== -1 && selectedElementStackIdx < nonTemplateElements.length - 1;
  const canMoveBackward = selectedElementStackIdx > 0;

  const renderLayerOrderSection = (targetIds, canUp, canDown) => (
    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Layer Order & Position</span>
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          disabled={!canUp}
          onClick={() => moveLayers(targetIds, 'forward')}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[10px] font-semibold transition-all duration-150 ${canUp ? 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 active:scale-95 shadow-xs' : 'bg-slate-100/70 border-slate-200/70 text-slate-300 cursor-not-allowed'}`}
          title="Move Layer Up / Bring Forward (Ctrl+])"
        >
          <ArrowUp size={14} />
          <span>Forward</span>
        </button>
        <button
          type="button"
          disabled={!canDown}
          onClick={() => moveLayers(targetIds, 'backward')}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[10px] font-semibold transition-all duration-150 ${canDown ? 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 active:scale-95 shadow-xs' : 'bg-slate-100/70 border-slate-200/70 text-slate-300 cursor-not-allowed'}`}
          title="Move Layer Down / Send Backward (Ctrl+[)"
        >
          <ArrowDown size={14} />
          <span>Backward</span>
        </button>
        <button
          type="button"
          disabled={!canUp}
          onClick={() => moveLayers(targetIds, 'front')}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[10px] font-semibold transition-all duration-150 ${canUp ? 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 active:scale-95 shadow-xs' : 'bg-slate-100/70 border-slate-200/70 text-slate-300 cursor-not-allowed'}`}
          title="Bring to Front (Ctrl+Shift+])"
        >
          <ChevronsUp size={14} />
          <span>Front</span>
        </button>
        <button
          type="button"
          disabled={!canDown}
          onClick={() => moveLayers(targetIds, 'back')}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[10px] font-semibold transition-all duration-150 ${canDown ? 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 active:scale-95 shadow-xs' : 'bg-slate-100/70 border-slate-200/70 text-slate-300 cursor-not-allowed'}`}
          title="Send to Back (Ctrl+Shift+[)"
        >
          <ChevronsDown size={14} />
          <span>Back</span>
        </button>
      </div>
    </div>
  );

  const renderPropertiesContent = () => {
    if (!selectedElement || selectedIds.length !== 1) {
      if (selectedIds.length > 1) {
        return (
          <div className="p-4 space-y-3">
            <div className="text-center py-2 text-slate-600 text-xs font-semibold">
              {selectedIds.length} items selected
            </div>
            {renderLayerOrderSection(selectedIds, true, true)}
          </div>
        );
      }
      return (
        <div className="text-center py-8 text-slate-400 text-xs font-medium">
          Select an element on the canvas to edit its properties.
        </div>
      );
    }
    return (
      <div className="p-4 space-y-4">
        {/* <div>
          <span className="text-[11px] text-slate-500 font-medium block mb-1">Layer Name</span>
          <input
            type="text"
            value={selectedElement.name || ''}
            onChange={(e) => updateElements(selectedIds, { name: e.target.value })}
            onBlur={(e) => {
              if (!e.target.value.trim()) {
                updateElements(selectedIds, { name: `${selectedElement.type.charAt(0).toUpperCase() + selectedElement.type.slice(1)} Layer` });
              }
            }}
            placeholder="Enter layer name..."
            className="w-full text-[16px] md:text-[11px] p-1.5 border border-slate-300 rounded bg-white outline-none focus:ring-2 focus:ring-blue-500 select-text"
          />
        </div> */}

        {renderLayerOrderSection(selectedIds, canMoveForward, canMoveBackward)}

        {selectedElement.type !== 'image' && (selectedElement.type !== 'pattern' || selectedElement.patternType !== 'custom') && selectedElement.type !== 'qr' && (
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500 font-medium">Color / Fill</span>
            <div className="flex items-center gap-2">
              <input type="color" value={selectedElement.fill || (selectedElement.type === 'drawing' ? selectedElement.stroke : '#3b82f6')} onChange={(e) => updateElements(selectedIds, selectedElement.type === 'drawing' ? {stroke: e.target.value} : { fill: e.target.value })} className="w-7 h-7 p-0 border-0 rounded cursor-pointer shadow-sm" />
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] text-slate-500 font-medium">Rotation</span>
            <span className="text-[10px] font-mono">{selectedElement.rotation || 0}°</span>
          </div>
          <div className="flex items-center gap-2">
            <input type="range" min="0" max="360" value={selectedElement.rotation || 0} onChange={(e) => updateElements(selectedIds, { rotation: parseInt(e.target.value) })} className="w-full" />
            <button onClick={() => updateElements(selectedIds, { rotation: ((selectedElement.rotation || 0) + 90) % 360 })} className="p-1.5 border rounded hover:bg-slate-50 text-slate-500 transition-colors" title="Rotate 90deg"><RotateCw size={14} /></button>
          </div>
        </div>

        {selectedElement.type === 'qr' && (
          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">QR Code Settings</span>
            <div>
              <span className="text-[10px] text-slate-500 block mb-1">URL / Data</span>
              <input type="text" value={selectedElement.qrData || ''} onChange={(e) => updateElements(selectedIds, { qrData: e.target.value })} className="w-full text-[16px] md:text-[11px] p-1.5 border border-slate-300 rounded bg-white outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between bg-white p-1.5 rounded border border-slate-200">
                <span className="text-[10px] text-slate-500">QR Color</span>
                <input type="color" value={selectedElement.qrColor || '#000000'} onChange={(e) => updateElements(selectedIds, { qrColor: e.target.value })} className="w-5 h-5 p-0 border-0 rounded cursor-pointer" />
              </div>
              <div className="flex items-center justify-between bg-white p-1.5 rounded border border-slate-200">
                <span className="text-[10px] text-slate-500">Background</span>
                <input type="color" value={selectedElement.qrBgColor || '#ffffff'} onChange={(e) => updateElements(selectedIds, { qrBgColor: e.target.value })} className="w-5 h-5 p-0 border-0 rounded cursor-pointer" />
              </div>
            </div>
            <div className="space-y-2 pt-1 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500">Border Stroke Color</span>
                <input type="color" value={selectedElement.strokeColor || '#000000'} onChange={(e) => updateElements(selectedIds, { strokeColor: e.target.value })} className="w-5 h-5 p-0 border-0 rounded cursor-pointer" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] text-slate-500">Border Width</span>
                  <span className="text-[10px] font-mono">{selectedElement.strokeWidth || 0}px</span>
                </div>
                <input type="range" min="0" max="30" value={selectedElement.strokeWidth || 0} onChange={(e) => updateElements(selectedIds, { strokeWidth: parseInt(e.target.value) })} className="w-full" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] text-slate-500">Corner Radius</span>
                  <span className="text-[10px] font-mono">{selectedElement.cornerRadius || 0}px</span>
                </div>
                <input type="range" min="0" max="50" value={selectedElement.cornerRadius || 0} onChange={(e) => updateElements(selectedIds, { cornerRadius: parseInt(e.target.value) })} className="w-full" />
              </div>
            </div>
          </div>
        )}

        {selectedElement.type === 'text' && (
          <>
            <div>
              <span className="text-[11px] text-slate-500 font-medium block mb-1">Text Content</span>
              <textarea 
                value={selectedElement.text} 
                onChange={(e) => {
                  const newText = e.target.value;
                  const scaleX = selectedElement.scaleX !== undefined ? selectedElement.scaleX : 1;
                  const scaleY = selectedElement.scaleY !== undefined ? selectedElement.scaleY : 1;
                  const dims = calculateTextDimensions(
                    newText,
                    selectedElement.fontSize,
                    selectedElement.fontFamily,
                    selectedElement.lineHeight || 1.2,
                    selectedElement.letterSpacing || 0,
                    selectedElement.vertical,
                    selectedElement.listType
                  );
                  updateElements(selectedIds, { text: newText, width: dims.width * scaleX, height: dims.height * scaleY });
                }} 
                className="w-full text-[16px] md:text-[11px] p-2 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none resize-none" 
                rows={3} 
              />
            </div>

            <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 font-medium block mb-1">Size(pt)</span>
                <input type="range" min="4" max="1264" value={Math.round(selectedElement.fontSize || 32)} onChange={(e) => updateElements(selectedIds, { fontSize: parseInt(e.target.value) || 4 })}  className="w-full" />
                <input type="number" min="4" max="1264" value={Math.round(selectedElement.fontSize || 32)} onChange={(e) => updateElements(selectedIds, { fontSize: parseInt(e.target.value) || 4 })} className="w-16 text-[16px] md:text-[11px] p-1.5 border border-slate-300 rounded bg-white text-center" />
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <span className="text-[11px] text-slate-500 font-medium block mb-1">Font</span>
                <select value={selectedElement.fontFamily || 'Inter'} onChange={(e) => updateElements(selectedIds, { fontFamily: e.target.value })} className="w-full text-[16px] md:text-[11px] p-1.5 border border-slate-300 rounded bg-white">
                  {GOOGLE_FONTS.map(font => <option key={font} value={font} style={{ fontFamily: font }}>{font}</option>)}
                </select>
              </div>
            </div>

            <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Typography & Layout</span>
              
              <div className="flex gap-2 mb-3">
                <div className="flex-1 bg-white p-1 rounded border border-slate-200 flex">
                  {['left', 'center', 'right', 'justify'].map(align => (
                    <button key={align} onClick={() => updateElements(selectedIds, { textAlign: align })} className={`flex-1 flex justify-center p-1 rounded transition-colors ${selectedElement.textAlign === align ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`} title={align}>
                      {align === 'left' && <AlignLeft size={12} />}
                      {align === 'center' && <AlignCenter size={12} />}
                      {align === 'right' && <AlignRight size={12} />}
                      {align === 'justify' && <AlignJustify size={12} />}
                    </button>
                  ))}
                </div>
                <div className="flex bg-white p-1 rounded border border-slate-200">
                  <button onClick={() => updateElements(selectedIds, { listType: 'none' })} className={`px-2 flex justify-center p-1 rounded transition-colors ${!selectedElement.listType || selectedElement.listType === 'none' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`} title="No List"><AlignLeft size={12} /></button>
                  <button onClick={() => updateElements(selectedIds, { listType: 'bullet' })} className={`px-2 flex justify-center p-1 rounded transition-colors ${selectedElement.listType === 'bullet' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`} title="Bullet List"><List size={12} /></button>
                  <button onClick={() => updateElements(selectedIds, { listType: 'number' })} className={`px-2 flex justify-center p-1 rounded transition-colors ${selectedElement.listType === 'number' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`} title="Numbered List"><ListOrdered size={12} /></button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 mb-2">
                <div>
                  <span className="text-[10px] text-slate-500 block mb-1">Line Height</span>
                  <input type="range" min="0.5" max="3" step="0.1" value={selectedElement.lineHeight || 1.2} onChange={(e) => updateElements(selectedIds, { lineHeight: parseFloat(e.target.value) })} className="w-full" />
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block mb-1">Letter Spac</span>
                  <input type="range" min="-10" max="50" step="1" value={selectedElement.letterSpacing || 0} onChange={(e) => updateElements(selectedIds, { letterSpacing: parseInt(e.target.value) })} className="w-full" />
                </div>
              </div>
              
              <button onClick={() => updateElements(selectedIds, { vertical: !selectedElement.vertical })} className={`w-full mt-2 flex items-center justify-center gap-2 p-1.5 rounded border text-[10px] font-medium transition-colors ${selectedElement.vertical ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
                <ArrowDown size={12} /> {selectedElement.vertical ? 'Vertical Text ON' : 'Vertical Text OFF'}
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Text Stroke Outline</span>
               <div className="flex items-center gap-2 mb-2">
                 <input type="color" value={selectedElement.strokeColor || '#000000'} onChange={(e) => updateElements(selectedIds, { strokeColor: e.target.value })} className="w-6 h-6 p-0 border-0 rounded cursor-pointer shrink-0" />
                 <input type="range" min="0" max="50" step="0.5" value={selectedElement.strokeWidth || 0} onChange={(e) => updateElements(selectedIds, { strokeWidth: parseFloat(e.target.value) })} className="w-full" />
                 <span className="text-[10px] font-mono w-8 text-right">{selectedElement.strokeWidth || 0}</span>
               </div>
               <div className="flex items-center gap-2">
                 <span className="text-[10px] text-slate-500 w-12">Position:</span>
                 <select value={selectedElement.strokePosition || 'outside'} onChange={(e) => updateElements(selectedIds, { strokePosition: e.target.value })} className="flex-1 text-[16px] md:text-[11px] p-1 border border-slate-300 rounded bg-white">
                   <option value="outside">Outside</option><option value="center">Center</option><option value="inside">Inside</option>
                 </select>
               </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Drop Shadow</span>
               <div className="grid grid-cols-2 gap-x-2 gap-y-3">
                 <div className="flex items-center gap-2">
                   <span className="text-[10px] text-slate-500 w-6">Col</span>
                   <input type="color" value={selectedElement.shadowColor || '#000000'} onChange={(e) => updateElements(selectedIds, { shadowColor: e.target.value })} className="flex-1 h-5 p-0 border-0 rounded cursor-pointer" />
                 </div>
                 <div className="flex items-center gap-2">
                   <span className="text-[10px] text-slate-500 w-6">Blur</span>
                   <input type="range" min="0" max="30" value={selectedElement.shadowBlur || 0} onChange={(e) => updateElements(selectedIds, { shadowBlur: parseInt(e.target.value) })} className="w-full" />
                 </div>
                 <div className="flex items-center gap-2">
                   <span className="text-[10px] text-slate-500 w-6">X</span>
                   <input type="range" min="-30" max="30" value={selectedElement.shadowX || 0} onChange={(e) => updateElements(selectedIds, { shadowX: parseInt(e.target.value) })} className="w-full" />
                 </div>
                 <div className="flex items-center gap-2">
                   <span className="text-[10px] text-slate-500 w-6">Y</span>
                   <input type="range" min="-30" max="30" value={selectedElement.shadowY || 0} onChange={(e) => updateElements(selectedIds, { shadowY: parseInt(e.target.value) })} className="w-full" />
                 </div>
               </div>
            </div>
          </>
        )}

        {selectedElement.type === 'pattern' && (
          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Pattern Density (1x - 20x)</span>
            <div className="flex items-center gap-2">
              <input type="range" min="0.5" max="20" step="0.5" value={selectedElement.patternScale || 1} onChange={(e) => updateElements(selectedIds, { patternScale: parseFloat(e.target.value) })} className="w-full" />
              <span className="text-[10px] font-mono w-8 text-right">{(selectedElement.patternScale || 1).toFixed(1)}x</span>
            </div>
          </div>
        )}

        {selectedElement.type === 'image' && !selectedElement.isTemplate && (
          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Crop size={12} /> Image Crop
              </span>
              {(selectedElement.cropT || selectedElement.cropR || selectedElement.cropB || selectedElement.cropL) ? (
                <button
                  onClick={() => resetCrop(selectedElement.id)}
                  className="text-[10px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                >
                  <RotateCcw size={11} /> Reset
                </button>
              ) : null}
            </div>
            <button
              onClick={() => startCropping(selectedElement)}
              className="w-full py-2.5 px-3 bg-white hover:bg-blue-50 text-blue-600 border border-blue-200 hover:border-blue-400 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Crop size={15} /> {croppingId === selectedElement.id ? 'Adjusting Crop on Canvas…' : 'Crop Image on Canvas'}
            </button>
            <p className="text-[10px] text-slate-400 text-center">
              Tip: Double-click any image on the canvas to crop directly.
            </p>
          </div>
        )}

        <div className="pt-2 border-t border-slate-200">
          <span className="text-[11px] text-slate-500 font-medium block mb-2">Flip Content</span>
          <div className="flex bg-slate-100 p-1 rounded border border-slate-200 mb-4">
            <button onClick={() => updateElements(selectedIds, { flipX: !selectedElement.flipX })} className={`flex-1 flex justify-center p-1.5 rounded transition-colors ${selectedElement.flipX ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500 hover:bg-slate-200'}`} title="Flip Horizontal">
              <FlipHorizontal size={16} />
            </button>
            <button onClick={() => updateElements(selectedIds, { flipY: !selectedElement.flipY })} className={`flex-1 flex justify-center p-1.5 rounded transition-colors ${selectedElement.flipY ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500 hover:bg-slate-200'}`} title="Flip Vertical">
              <FlipVertical size={16} />
            </button>
          </div>

          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] text-slate-500 font-medium">Transparency</span>
            <span className="text-[10px] font-mono">{Math.round((selectedElement.opacity !== undefined ? selectedElement.opacity : 1) * 100)}%</span>
          </div>
          <input type="range" min="0" max="1" step="0.05" value={selectedElement.opacity !== undefined ? selectedElement.opacity : 1} onChange={(e) => updateElements(selectedIds, { opacity: parseFloat(e.target.value) })} className="w-full" />
        </div>
      </div>
    );
  };

  const displayLayers = [...nonTemplateElements].reverse();

  return (
    <div className="flex h-screen w-full bg-slate-100 font-sans text-slate-800 overflow-hidden touch-none select-none">
      <style>{`
        @keyframes smoothFadeIn {
          from { opacity: 0; transform: translateY(6px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes smoothSheetUp {
          from { opacity: 0; transform: translateY(18px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-smooth-fade {
          animation: smoothFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .animate-smooth-sheet {
          animation: smoothSheetUp 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {isInitializing && (
        <div className="absolute inset-0 z-[9999] flex flex-col items-center justify-center bg-slate-100">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600 mb-4" />
          <p className="text-sm font-medium text-slate-600">Loading your workspace...</p>
        </div>
      )}

      {(isMobileToolsOpen || isMobileLayersOpen || isMobilePropertiesOpen) && (
        <div 
          className="md:hidden fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-40 transition-opacity duration-300" 
          onClick={() => { setIsMobileToolsOpen(false); setIsMobileLayersOpen(false); setIsMobilePropertiesOpen(false); }} 
        />
      )}

      {isQRModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm animate-smooth-fade">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-slate-800 flex items-center gap-2"><QrCode size={18}/> Generate QR Code</h3>
              <button onClick={() => setIsQRModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors"><X size={18}/></button>
            </div>
            <p className="text-xs text-slate-500 mb-3">Enter a website URL or text to generate a scannable QR code.</p>
            <input 
              type="text" placeholder="https://example.com" value={qrInputValue} onChange={(e) => setQrInputValue(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[16px] md:text-sm mb-4 focus:ring-2 focus:ring-blue-500 outline-none select-text"
            />
            <button onClick={handleAddQR} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 rounded-lg transition-colors">
              Add QR
            </button>
          </div>
        </div>
      )}

      <aside className={`fixed md:relative inset-y-0 left-0 w-[85vw] max-w-[300px] md:w-72 bg-white border-r border-slate-200 flex flex-col shadow-2xl md:shadow-sm z-50 transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isMobileToolsOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`} 
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))', paddingBottom: '12px' }}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <img src="/rps-logo.png" alt="Logo" width={160} height={40} className="rounded-lg object-contain" style={{ width: "auto", height: "40px" }} />
          <button className="md:hidden p-1.5 text-slate-400 bg-white rounded-md border shadow-sm active:scale-95 transition-transform" onClick={() => setIsMobileToolsOpen(false)}><X size={18}/></button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y pb-20 md:pb-0">
          
          <div className="border-b border-slate-200 bg-white">
            <button onClick={() => toggleMenu('tools')} className="w-full p-3 flex items-center justify-between hover:bg-slate-50 transition-colors">
               <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2"><MousePointer size={14} className="text-slate-400"/> Workspace Tools</h2>
               <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${menuState.tools ? 'rotate-180' : ''}`} />
            </button>
            {menuState.tools && (
              <div className="p-3 pt-0 animate-smooth-fade">
                <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <button onClick={() => setActiveTool('select')} className={`flex-1 flex justify-center items-center gap-2 p-1.5 rounded transition-all ${activeTool === 'select' ? 'bg-white shadow-sm text-blue-600 font-medium' : 'text-slate-500 hover:bg-slate-200'}`} title="Select/Move">
                    <MousePointer size={14} /> <span className="text-[11px]">Select</span>
                  </button>
                  <button onClick={() => setActiveTool('pan')} className={`flex-1 flex justify-center items-center gap-2 p-1.5 rounded transition-all ${activeTool === 'pan' ? 'bg-white shadow-sm text-blue-600 font-medium' : 'text-slate-500 hover:bg-slate-200'}`} title="Pan Canvas">
                    <Hand size={14} /> <span className="text-[11px]">Pan</span>
                  </button>
                  <button onClick={() => setActiveTool('draw')} className={`flex-1 flex justify-center items-center gap-2 p-1.5 rounded transition-all ${activeTool === 'draw' ? 'bg-white shadow-sm text-indigo-600 font-medium' : 'text-slate-500 hover:bg-slate-200'}`} title="Free Draw">
                    <Pencil size={14} /> <span className="text-[11px]">Draw</span>
                  </button>
                </div>
                {activeTool === 'draw' && (
                  <div className="mt-3 p-3 bg-indigo-50/50 border border-indigo-100 rounded-lg space-y-3 animate-smooth-fade">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-500">Color</span>
                      <input type="color" value={drawSettings.color} onChange={(e) => setDrawSettings({...drawSettings, color: e.target.value})} className="w-6 h-6 p-0 border-0 rounded cursor-pointer" />
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block mb-1">Stroke Width ({drawSettings.width}px)</span>
                      <input type="range" min="1" max="50" value={drawSettings.width} onChange={(e) => setDrawSettings({...drawSettings, width: parseInt(e.target.value)})} className="w-full" />
                    </div>
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between px-1">
                  <span className="text-[11px] text-slate-500 font-medium">Artboard Background</span>
                  <input type="color" value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} className="w-6 h-6 p-0 border-0 rounded overflow-hidden cursor-pointer shadow-sm" />
                </div>
              </div>
            )}
          </div>

          <div className="border-b border-slate-200 bg-white">
            <button onClick={() => toggleMenu('add')} className="w-full p-3 flex items-center justify-between hover:bg-slate-50 transition-colors">
               <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2"><Plus size={14} className="text-slate-400"/> Add Elements</h2>
               <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${menuState.add ? 'rotate-180' : ''}`} />
            </button>
            {menuState.add && (
              <div className="p-3 pt-0 grid grid-cols-2 gap-2 animate-smooth-fade">
                <button onClick={() => addElement('text')} className="flex flex-col items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 hover:border-blue-400 active:scale-95 transition-all">
                  <Type size={18} className="text-slate-600 mb-1" />
                  <span className="text-[10px] font-medium">Text</span>
                </button>

                <div className="relative">
                  <button onClick={() => setShowShapeMenu(!showShapeMenu)} className={`w-full h-full flex flex-col items-center justify-center p-2.5 rounded-lg border transition-all active:scale-95 ${showShapeMenu ? 'border-blue-400 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50 hover:border-blue-400 bg-white'}`}>
                    <Square size={18} className="text-slate-600 mb-1" />
                    <span className="text-[10px] font-medium">Shapes</span>
                  </button>
                </div>

                {showShapeMenu && (
                  <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5 grid grid-cols-3 gap-1.5 animate-smooth-fade">
                    <div className="col-span-3 text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 px-1">Select Shape</div>
                    <button onClick={() => addShape('rect')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><Square size={16} className="text-blue-600" /> Rect</button>
                    <button onClick={() => addShape('circle')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><CircleIcon size={16} className="text-blue-600" /> Circle</button>
                    <button onClick={() => addShape('star')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><Star size={16} className="text-amber-500" /> Star</button>
                    <button onClick={() => addShape('triangle')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><Triangle size={16} className="text-indigo-600" /> Tri</button>
                    <button onClick={() => addShape('cross')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><Plus size={16} className="text-red-500" /> Cross</button>
                    <button onClick={() => addShape('arrow')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><ArrowRight size={16} className="text-emerald-600" /> Arrow</button>
                    <button onClick={() => addShape('phone')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><Phone size={16} className="text-purple-600" /> Phone</button>
                    <button onClick={() => addShape('pin')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><MapPin size={16} className="text-purple-600" /> Location</button>
                    <button onClick={() => addShape('sun')} className="flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-lg text-[10px] font-medium active:scale-95 transition-all"><Sun size={16} className="text-orange-500" /> Sun</button>
                  </div>
                )}

                <button onClick={() => customPatternInputRef.current?.click()} className="flex flex-col items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 hover:border-blue-400 active:scale-95 transition-all">
                  <LayoutGrid size={18} className="text-indigo-600 mb-1" />
                  <span className="text-[10px] font-medium">Pattern</span>
                  <input type="file" ref={customPatternInputRef} onChange={(e) => handleFileUpload(e, true)} accept="image/png, image/jpeg, image/svg+xml" className="hidden" />
                </button>

                <button onClick={() => fileInputRef.current?.click()} className="flex flex-col items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 hover:border-blue-400 active:scale-95 transition-all">
                  <ImagePlus size={18} className="text-slate-600 mb-1" />
                  <span className="text-[10px] font-medium">Photo</span>
                  <input type="file" ref={fileInputRef} onChange={(e) => handleFileUpload(e, false)} accept="image/png, image/jpeg, image/svg+xml" className="hidden" />
                </button>
                
                <button onClick={() => setIsQRModalOpen(true)} className="flex flex-col items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 hover:border-blue-400 active:scale-95 transition-all">
                  <QrCode size={18} className="text-slate-600 mb-1" />
                  <span className="text-[10px] font-medium">QR Code</span>
                </button>
              </div>
            )}
          </div>

          {selectedIds.length > 1 && (
            <div className="p-4 bg-slate-50 space-y-3 border-b border-slate-200">
               <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Batch Actions</h2>
               <div className="text-[11px] font-medium text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200 text-center shadow-xs">
                  {selectedIds.length} Elements Selected
               </div>
               {renderLayerOrderSection(selectedIds, true, true)}
               <button onClick={deleteSelected} className="w-full py-2 bg-red-50 text-red-600 rounded-lg border border-red-200 hover:bg-red-100 text-xs font-semibold flex justify-center items-center gap-2 transition-colors">
                   <Trash2 size={14} /> Delete Group
               </button>
            </div>
          )}

          <div className="hidden md:block">
            {selectedElement && selectedIds.length === 1 && activeTool !== 'draw' && (
              <div className="bg-white">
                <button onClick={() => toggleMenu('props')} className="w-full p-3 flex items-center justify-between hover:bg-slate-50 transition-colors border-b border-slate-200">
                   <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                      Properties <span className="bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded text-[9px] capitalize">{selectedElement.type}</span>
                   </h2>
                   <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${menuState.props ? 'rotate-180' : ''}`} />
                </button>
                {menuState.props && renderPropertiesContent()}
              </div>
            )}
          </div>

        </div>
      </aside>

      <main 
        className="flex-1 flex flex-col h-full relative pb-20 md:pb-0" 
        onPointerDownCapture={(e) => {
          activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (activePointers.current.size === 2) {
            wasMultiTouchRef.current = true;
            if (dragAction && ['move', 'resize', 'rotate'].includes(dragAction.type) && dragStartElementsRef.current) {
              setElements(dragStartElementsRef.current);
              dragStartElementsRef.current = null;
            }
            if (dragAction?.target && dragAction?.pointerId) {
              try { dragAction.target.releasePointerCapture(dragAction.pointerId); } catch (err) {}
            }
            const pts = Array.from(activePointers.current.values());
            const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
            const midX = (pts[0].x + pts[1].x) / 2;
            const midY = (pts[0].y + pts[1].y) / 2;
            touchRef.current = {
              type: 'multitouch',
              initialDist: dist,
              initialMidX: midX,
              initialMidY: midY,
              initialZoom: zoomLevel,
              initialPanX: panOffset.x,
              initialPanY: panOffset.y,
              isPinching: false,
            };
            setDragAction(null);
            setSelectionBox(null);
            setAlignmentGuides([]);
          }
        }}
        onPointerMoveCapture={(e) => {
          if (activePointers.current.has(e.pointerId)) {
            activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }
          if (activePointers.current.size >= 2 && touchRef.current?.type === 'multitouch') {
            e.stopPropagation();
            e.preventDefault();
            const pts = Array.from(activePointers.current.values()).slice(0, 2);
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const midX = (pts[0].x + pts[1].x) / 2;
            const midY = (pts[0].y + pts[1].y) / 2;

            const distDelta = dist - touchRef.current.initialDist;
            if (!touchRef.current.isPinching && Math.abs(distDelta) >= PINCH_DEADZONE_PX) {
              touchRef.current.isPinching = true;
            }

            let newZoom = touchRef.current.initialZoom;
            if (touchRef.current.isPinching) {
              const adjustedDelta = distDelta > 0 ? distDelta - PINCH_DEADZONE_PX : distDelta + PINCH_DEADZONE_PX;
              const effectiveDist = Math.max(10, touchRef.current.initialDist + adjustedDelta);
              newZoom = Math.max(0.05, Math.min(5, touchRef.current.initialZoom * (effectiveDist / touchRef.current.initialDist)));
            }

            const actualZoomRatio = newZoom / touchRef.current.initialZoom;
            if (containerRef.current) {
              const rect = containerRef.current.getBoundingClientRect();
              const containerCenterX = rect.left + rect.width / 2;
              const containerCenterY = rect.top + rect.height / 2;
              const focalOffsetX = touchRef.current.initialMidX - (containerCenterX + touchRef.current.initialPanX);
              const focalOffsetY = touchRef.current.initialMidY - (containerCenterY + touchRef.current.initialPanY);
              const newPanX = (midX - containerCenterX) - focalOffsetX * actualZoomRatio;
              const newPanY = (midY - containerCenterY) - focalOffsetY * actualZoomRatio;
              setPanOffset({ x: newPanX, y: newPanY });
            } else {
              setPanOffset({
                x: touchRef.current.initialPanX + (midX - touchRef.current.initialMidX),
                y: touchRef.current.initialPanY + (midY - touchRef.current.initialMidY),
              });
            }
            setZoomLevel(newZoom);
          }
        }}
        onPointerUpCapture={(e) => {
          activePointers.current.delete(e.pointerId);
          if (activePointers.current.size < 2) {
            touchRef.current = null;
          }
          if (activePointers.current.size === 0) {
            wasMultiTouchRef.current = false;
          }
        }}
        onPointerCancelCapture={(e) => {
          activePointers.current.delete(e.pointerId);
          if (activePointers.current.size < 2) {
            touchRef.current = null;
          }
          if (activePointers.current.size === 0) {
            wasMultiTouchRef.current = false;
          }
        }}
        onPointerMove={handlePointerMove} 
        onPointerUp={handlePointerUp}
      >
        <header 
          className="bg-white border-b border-slate-200 flex items-center justify-between px-3 md:px-6 shadow-sm z-10 shrink-0 md:h-14"
          style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))', paddingBottom: '12px' }}
        >
          <div className="flex items-center gap-2 md:gap-4 text-[11px] font-semibold text-slate-500">
            <div className="hidden md:flex items-center bg-slate-100 p-0.5 rounded border border-slate-200">
              <button onClick={() => setShowTemplate(!showTemplate)} className={`px-2 py-1 hover:bg-white rounded flex items-center gap-1 transition-colors ${showTemplate ? 'text-blue-600 font-medium' : 'text-slate-400'}`} title="Toggle Guides Visibility">
                {showTemplate ? <Eye size={12} /> : <EyeOff size={12} />} <span>Guides</span>
              </button>
              <div className="w-px h-3 bg-slate-300 mx-1"></div>
              <button onClick={() => setShowGrid(!showGrid)} className={`px-2 py-1 hover:bg-white rounded flex items-center gap-1 transition-colors ${showGrid ? 'text-indigo-600 font-medium' : 'text-slate-400'}`} title="Toggle Grid">
                <Grid3X3 size={12} /> <span>Grid</span>
              </button>
            </div>

            <div className="md:hidden relative">
              <button 
                onClick={() => setIsMobileHeaderMenuOpen(!isMobileHeaderMenuOpen)} 
                className={`p-2 rounded-lg border transition-colors ${isMobileHeaderMenuOpen ? 'bg-blue-50 border-blue-300 text-blue-600' : 'bg-slate-100 border-slate-200 text-slate-600'}`}
                title="Canvas Options Menu"
              >
                <Menu size={18} />
              </button>
              
              {isMobileHeaderMenuOpen && (
                <div className="absolute top-full left-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-xl p-2 space-y-1.5 z-50 animate-smooth-fade">
                  <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider px-2 py-1">Canvas Settings</div>
                  <button onClick={() => { setShowTemplate(!showTemplate); setIsMobileHeaderMenuOpen(false); }} className="w-full flex items-center justify-between p-2 rounded-lg text-xs hover:bg-slate-50 text-slate-700">
                    <span className="flex items-center gap-2"><Eye size={14}/> Guides</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${showTemplate ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>{showTemplate ? 'ON' : 'OFF'}</span>
                  </button>
                  <button onClick={() => { setShowGrid(!showGrid); setIsMobileHeaderMenuOpen(false); }} className="w-full flex items-center justify-between p-2 rounded-lg text-xs hover:bg-slate-50 text-slate-700">
                    <span className="flex items-center gap-2"><Grid3X3 size={14}/> Grid Overlay</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${showGrid ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>{showGrid ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center bg-slate-100 p-0.5 rounded border border-slate-200">
              <button onClick={handleUndo} disabled={historyIndex === 0} className={`px-2 py-1 rounded flex items-center gap-1 transition-colors ${historyIndex === 0 ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-white hover:text-blue-600'}`} title="Undo (Ctrl+Z)">
                <Undo2 size={16} />
              </button>
              <div className="w-px h-3 bg-slate-300 mx-1"></div>
              <button onClick={handleRedo} disabled={historyIndex === history.length - 1} className={`px-2 py-1 rounded flex items-center gap-1 transition-colors ${historyIndex === history.length - 1 ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-white hover:text-blue-600'}`} title="Redo (Ctrl+Y)">
                <Redo2 size={16} />
              </button>
            </div>
            
            <div className="hidden sm:flex items-center bg-slate-100 p-0.5 rounded border border-slate-200">
              <button onClick={handleFitToScreen} className="px-2 py-1 hover:bg-white rounded text-slate-500 transition-colors" title="Fit to Screen"><Maximize size={12} /></button>
              <button onClick={() => setZoomLevel(Math.max(0.05, zoomLevel / 1.25))} className="px-2 py-1 hover:bg-white rounded transition-colors" title="Zoom Out"><ZoomOut size={12} /></button>
              <span className="px-1 font-mono text-[10px] w-10 text-center">{Math.round(zoomLevel * 100)}%</span>
              <button onClick={() => setZoomLevel(Math.min(5, zoomLevel * 1.25))} className="px-2 py-1 hover:bg-white rounded transition-colors" title="Zoom In"><ZoomIn size={12} /></button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {props.sideLabel ? <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-200">{props.sideLabel}</span> : null}
            <button onClick={props.onBack} className="flex items-center gap-1.5 px-3 md:px-4 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold rounded border border-slate-200 shadow-sm transition-colors">Back</button>
            <button onClick={() => handleExportSVG(true)} disabled={isExporting} className="flex items-center gap-1.5 px-3 md:px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-semibold rounded shadow-sm transition-colors">{isExporting ? 'Saving…' : 'Save & Next'}</button>
          </div>
        </header>

        <div ref={containerRef} className="flex-1 overflow-hidden bg-[#f1f2f2] relative select-none" onPointerDown={handleContainerPointerDown} onWheel={handleWheel}>
          {isExporting && (
            <div className="absolute inset-0 z-[9999] flex flex-col items-center justify-center gap-3 bg-[#f1f2f2]">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
              <p className="text-sm font-medium text-slate-600">Generating Vector SVG…</p>
            </div>
          )}

          {croppingId && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[1300] bg-slate-900/95 backdrop-blur text-white px-3 py-2 rounded-2xl shadow-2xl border border-slate-700 flex flex-wrap items-center justify-center gap-1.5 max-w-[94vw] animate-smooth-sheet"
            >
              {(['free', '1:1', '4:3', '16:9', '3:4'] as const).map(ratio => (
                <button
                  key={ratio}
                  onClick={() => applyCropPreset(ratio)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${cropAspect === ratio ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                >
                  {ratio === 'free' ? 'Free' : ratio}
                </button>
              ))}
              <div className="w-px h-5 bg-slate-700 mx-0.5" />
              <button
                onClick={() => resetCrop(croppingId)}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
                title="Reset Crop"
              >
                <RotateCcw size={13} /> Reset
              </button>
              <button
                onClick={() => finishCropping(false)}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
              >
                <X size={14} /> Cancel
              </button>
              <button
                onClick={() => finishCropping(true)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 shadow"
              >
                <Check size={14} /> Done
              </button>
            </div>
          )}

          <div className="md:hidden fixed bottom-24 right-4 z-30 bg-white/95 backdrop-blur border border-slate-200 rounded-full shadow-lg flex items-center p-1 gap-1">
            <button onClick={() => setZoomLevel(Math.max(0.05, zoomLevel / 1.25))} className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-full active:scale-90 transition-transform" title="Zoom Out">
              <ZoomOut size={16} />
            </button>
            <span className="text-[10px] font-mono px-1 font-bold text-slate-700">{Math.round(zoomLevel * 100)}%</span>
            <button onClick={() => setZoomLevel(Math.min(5, zoomLevel * 1.25))} className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-full active:scale-90 transition-transform" title="Zoom In">
              <ZoomIn size={16} />
            </button>
            <div className="w-px h-4 bg-slate-200 mx-0.5" />
            <button onClick={handleFitToScreen} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-full active:scale-90 transition-transform" title="Fit Screen">
              <Maximize size={14} />
            </button>
          </div>

          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: `translate(calc(-50% + ${panOffset.x}px), calc(-50% + ${panOffset.y}px))` }}>
            
            <div style={{ position: 'relative', width: canvasSize.width * zoomLevel, height: canvasSize.height * zoomLevel }}>
              
              <div style={{ position: 'absolute', top: -30, left: 0, width: '100%', height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 10 }}>
                <div style={{ position: 'absolute', left: 0, height: 10, width: 1, backgroundColor: '#64748b' }} />
                <div style={{ width: '100%', height: 1, backgroundColor: '#64748b' }} />
                <div style={{ position: 'absolute', right: 0, height: 10, width: 1, backgroundColor: '#64748b' }} />
                <div style={{ position: 'absolute', backgroundColor: '#e2e8f0', padding: '0 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', color: '#475569' }}>{toInches(canvasSize.width)}"</div>
              </div>
              <div style={{ position: 'absolute', top: 0, left: -30, height: '100%', width: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 10 }}>
                <div style={{ position: 'absolute', top: 0, width: 10, height: 1, backgroundColor: '#64748b' }} />
                <div style={{ height: '100%', width: 1, backgroundColor: '#64748b' }} />
                <div style={{ position: 'absolute', bottom: 0, width: 10, height: 1, backgroundColor: '#64748b' }} />
                <div style={{ position: 'absolute', backgroundColor: '#e2e8f0', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', color: '#475569', transform: 'rotate(-90deg)', whiteSpace: 'nowrap' }}>{toInches(canvasSize.height)}"</div>
              </div>

              <div id="design-artboard" ref={canvasRef} style={{ width: '100%', height: '100%', position: 'relative', backgroundColor: backgroundColor, overflow: 'hidden' }}>
                
                {showGrid && (
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none',
                    backgroundImage: `linear-gradient(to right, rgba(0,0,0,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.1) 1px, transparent 1px)`,
                    backgroundSize: `${ppi * zoomLevel}px ${ppi * zoomLevel}px`, zIndex: 5
                  }} />
                )}

                {elements.map((el, index) => {
                  if (el.hidden) return null;
                  if (el.isTemplate && (!showTemplate || isExporting)) return null;

                  let isOutOfBounds = false;
                  if (el.type === 'text') {
                    const b = getElementRotatedBounds(el);
                    isOutOfBounds = b.minX < 0 || b.maxX > canvasSize.width || b.minY < 0 || b.maxY > canvasSize.height;
                  }
                  const baseStyle = {
                    position: 'absolute', left: el.isTemplate ? 0 : el.x * zoomLevel, top: el.isTemplate ? 0 : el.y * zoomLevel, 
                    width: (el.isTemplate ? canvasSize.width : el.width) * zoomLevel, height: (el.isTemplate ? canvasSize.height : el.height) * zoomLevel,
                    transform: `rotate(${el.rotation || 0}deg)`, transformOrigin: 'center center',
                    outline: 'none',
                    pointerEvents: (el.locked && activeTool !== 'pan') || activeTool === 'draw' || el.isTemplate ? 'none' : 'auto',
                    opacity: el.opacity !== undefined ? el.opacity : 1,
                    zIndex: el.isTemplate ? 5000 : 10 + index
                  };

                  const isMirroredX = el.isTemplate ? Boolean(props.mirrorTemplate) : Boolean(el.flipX);
                  const contentWrapperStyle = {
                    width: '100%', height: '100%',
                    transform: `scaleX(${isMirroredX ? -1 : 1}) scaleY(${el.flipY ? -1 : 1})`,
                    transformOrigin: 'center center'
                  };

                  let elementContent = null;

                  if (el.type === 'shape') {
                    elementContent = (
                      <div key={el.id} style={baseStyle} onPointerDown={(e) => handlePointerDown(e, el.id, 'move')}>
                        <div style={contentWrapperStyle}>{renderShapeSvg(el.shapeType, el.fill)}</div>
                      </div>
                    );
                  } else if (el.type === 'qr') {
                    const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(el.qrData || 'https://example.com')}&color=${(el.qrColor || '#000000').replace('#','')}&bgcolor=${(el.qrBgColor || '#ffffff').replace('#','')}`;
                    const canvasScaleFactor = Math.max(canvasSize.width, canvasSize.height) / 800;
                    const computedStrokeWidth = (el.strokeWidth || 0) * canvasScaleFactor * zoomLevel;
                    const computedCornerRadius = (el.cornerRadius || 0) * canvasScaleFactor * zoomLevel;

                    elementContent = (
                      <div key={el.id} style={baseStyle} onPointerDown={(e) => handlePointerDown(e, el.id, 'move')}>
                        <div 
                          style={{
                            ...contentWrapperStyle,
                            border: computedStrokeWidth > 0 ? `${computedStrokeWidth}px solid ${el.strokeColor || '#000000'}` : 'none',
                            borderRadius: `${computedCornerRadius}px`,
                            overflow: 'hidden',
                            backgroundColor: el.qrBgColor || '#ffffff'
                          }}
                        >
                          <img src={qrImgUrl} alt="QR Code" style={{ width: '100%', height: '100%', objectFit: 'fill', pointerEvents: 'none' }} draggable={false} />
                        </div>
                      </div>
                    );
                  } else if (el.type === 'text') {
                    const canvasScaleFactor = Math.max(canvasSize.width, canvasSize.height) / 800;
                    const computedStrokeWidth = (el.strokeWidth || 0) * canvasScaleFactor * zoomLevel;
                    const computedShadowBlur = (el.shadowBlur || 0) * canvasScaleFactor * zoomLevel;
                    const computedShadowX = (el.shadowX || 0) * canvasScaleFactor * zoomLevel;
                    const computedShadowY = (el.shadowY || 0) * canvasScaleFactor * zoomLevel;

                    const hasShadow = el.shadowColor && (el.shadowBlur > 0 || el.shadowX !== 0 || el.shadowY !== 0);
                    const hasStroke = computedStrokeWidth > 0 && el.strokeColor;

                    const textScaleX = el.scaleX !== undefined ? el.scaleX : 1;
                    const textScaleY = el.scaleY !== undefined ? el.scaleY : 1;
                    const unscaledWidth = (el.width / Math.max(0.01, textScaleX)) * zoomLevel;
                    const unscaledHeight = (el.height / Math.max(0.01, textScaleY)) * zoomLevel;
                    const flipTranslateX = el.flipX ? el.width * zoomLevel : 0;
                    const flipTranslateY = el.flipY ? el.height * zoomLevel : 0;

                    const textInnerStyle = {
                      width: `${unscaledWidth}px`,
                      height: `${unscaledHeight}px`,
                      transform: `translate(${flipTranslateX}px, ${flipTranslateY}px) scale(${textScaleX * (el.flipX ? -1 : 1)}, ${textScaleY * (el.flipY ? -1 : 1)})`,
                      transformOrigin: '0 0',
                      position: 'relative'
                    };

                    const commonTextStyle = {
                      fontSize: `${el.fontSize * zoomLevel}px`,
                      fontFamily: `"${el.fontFamily}", sans-serif`,
                      lineHeight: el.lineHeight || 1.2,
                      letterSpacing: `${(el.letterSpacing || 0) * zoomLevel}px`,
                      textAlign: el.textAlign || 'left',
                      writingMode: el.vertical ? 'vertical-rl' : 'horizontal-tb',
                      textOrientation: el.vertical ? 'upright' : 'mixed',
                      whiteSpace: 'pre',
                      overflow: 'visible',
                      width: '100%',
                      height: '100%',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      margin: 0,
                      padding: 0
                    };

                    const renderTextContent = (textValue) => {
                      if (el.listType === 'number') {
                        return (
                          <ol style={{ margin: 0, paddingLeft: '1.2em', listStyleType: 'decimal' }}>
                            {textValue.split('\n').map((line, i) => <li key={i}>{line}</li>)}
                          </ol>
                        );
                      } else if (el.listType === 'bullet') {
                        return (
                          <ul style={{ margin: 0, paddingLeft: '1.2em', listStyleType: 'disc' }}>
                            {textValue.split('\n').map((line, i) => <li key={i}>{line}</li>)}
                          </ul>
                        );
                      }
                      return textValue;
                    };

                    const isEditing = editingTextId === el.id;

                    elementContent = (
                      <React.Fragment key={el.id}>
                        <div 
                          style={baseStyle} 
                          onPointerDown={(e) => {
                            if (isEditing) e.stopPropagation(); 
                            else handlePointerDown(e, el.id, 'move');
                          }}
                          onDoubleClick={() => {
                            if (el.locked || el.isTemplate || activeTool === 'draw') return;
                            setEditingTextId(el.id);
                          }}
                          title={isEditing ? "" : "Double-click to edit text"}
                        >
                          <div style={textInnerStyle}>
                            {isEditing ? (
                              <textarea
                                autoFocus
                                wrap="off"
                                value={el.text}
                                onChange={(e) => {
                                  const newText = e.target.value;
                                  const dims = calculateTextDimensions(
                                    newText,
                                    el.fontSize,
                                    el.fontFamily,
                                    el.lineHeight || 1.2,
                                    el.letterSpacing || 0,
                                    el.vertical,
                                    el.listType
                                  );
                                  setElements(elements.map(item => item.id === el.id ? { ...item, text: newText, width: dims.width * textScaleX, height: dims.height * textScaleY } : item));
                                }}
                                onBlur={(e) => {
                                   setEditingTextId(null);
                                   const newText = e.target.value;
                                   const dims = calculateTextDimensions(
                                     newText,
                                     el.fontSize,
                                     el.fontFamily,
                                     el.lineHeight || 1.2,
                                     el.letterSpacing || 0,
                                     el.vertical,
                                     el.listType
                                   );
                                   updateElementsState(elements.map(item => item.id === el.id ? { ...item, text: newText, width: dims.width * textScaleX, height: dims.height * textScaleY } : item));
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                     setEditingTextId(null);
                                     const dims = calculateTextDimensions(
                                       el.text,
                                       el.fontSize,
                                       el.fontFamily,
                                       el.lineHeight || 1.2,
                                       el.letterSpacing || 0,
                                       el.vertical,
                                       el.listType
                                     );
                                     updateElementsState(elements.map(item => item.id === el.id ? { ...item, width: dims.width * textScaleX, height: dims.height * textScaleY } : item));
                                  }
                                  e.stopPropagation();
                                }}
                                style={{
                                  ...commonTextStyle,
                                  color: el.fill,
                                  background: 'transparent', border: 'none', outline: 'none', resize: 'none'
                                }}
                              />
                            ) : (
                              <>
                                {hasShadow && (
                                  <div style={{
                                    ...commonTextStyle,
                                    color: el.shadowColor,
                                    textShadow: `${computedShadowX}px ${computedShadowY}px ${computedShadowBlur}px ${el.shadowColor}`,
                                    zIndex: 1
                                  }}>
                                    {renderTextContent(el.text)}
                                  </div>
                                )}

                                {hasStroke && (
                                  <div style={{
                                    ...commonTextStyle,
                                    color: 'transparent',
                                    WebkitTextStroke: `${computedStrokeWidth}px ${el.strokeColor}`,
                                    zIndex: 2
                                  }}>
                                    {renderTextContent(el.text)}
                                  </div>
                                )}

                                <div style={{
                                  ...commonTextStyle,
                                  color: el.fill,
                                  zIndex: 3
                                }}>
                                  {renderTextContent(el.text)}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                        
                        {isOutOfBounds && !el.locked && !el.isTemplate && !isExporting && (
                          <div 
                            style={{ 
                              position: 'absolute', 
                              left: Math.max(10, Math.min((el.x + el.width) * zoomLevel - 15, canvasSize.width * zoomLevel - 30)), 
                              top: Math.max(10, Math.min(el.y * zoomLevel - 15, canvasSize.height * zoomLevel - 30)), 
                              zIndex: 4999 
                            }} 
                            className="group pointer-events-auto cursor-help"
                            onPointerDown={(e) => { e.stopPropagation(); setActiveTooltip(activeTooltip === el.id ? null : el.id); }}
                          >
                            <AlertTriangle size={20} className="text-red-500 bg-white rounded-full p-0.5 shadow-md border border-red-200" />
                            <div className={`z-99 absolute top-full left-1/2 -translate-x-1/2 mt-2 w-48 p-2 bg-slate-800 text-white text-[10px] rounded shadow-lg transition-opacity pointer-events-none text-center ${activeTooltip === el.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                              The text is outside of the design canvas and will be cut during printing.
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-800"></div>
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  } else if (el.type === 'image') {
                    const isLowRes = el.origImgWidth && (el.origImgWidth / (el.width / ppi)) < 100;
                    const isCroppingThis = croppingId === el.id;

                    elementContent = (
                      <React.Fragment key={el.id}>
                        <div
                          style={baseStyle}
                          onPointerDown={(e) => {
                            if (isCroppingThis) { e.stopPropagation(); return; }
                            handlePointerDown(e, el.id, 'move');
                          }}
                          onDoubleClick={() => startCropping(el)}
                        >
                          {isCroppingThis && (
                            <img
                              src={el.src}
                              alt=""
                              style={{ ...contentWrapperStyle, position: 'absolute', inset: 0, objectFit: 'fill', opacity: 0.28, pointerEvents: 'none' }}
                              draggable={false}
                            />
                          )}
                          <img 
                            src={el.src} alt={el.name} 
                            style={{ 
                              ...contentWrapperStyle, objectFit: 'fill', pointerEvents: 'none',
                              clipPath: (el.cropT || el.cropR || el.cropB || el.cropL) ? `inset(${el.cropT || 0}% ${el.cropR || 0}% ${el.cropB || 0}% ${el.cropL || 0}%)` : 'none'
                            }} draggable={false} 
                          />
                        </div>

                        {isLowRes && !el.locked && !el.isTemplate && !isExporting && (
                          <div 
                            style={{ 
                              position: 'absolute', 
                              left: (el.x + el.width / 2) * zoomLevel, 
                              top: (el.y + el.height / 2) * zoomLevel, 
                              transform: 'translate(-50%, -50%)',
                              zIndex: 4999 
                            }} 
                            className="group pointer-events-auto cursor-help"
                            onPointerDown={(e) => { e.stopPropagation(); setActiveTooltip(activeTooltip === el.id ? null : el.id); }}
                          >
                            <div className="bg-white rounded-full p-1.5 shadow-lg border-2 border-red-500 flex items-center justify-center">
                              <AlertTriangle size={24} className="text-red-600" />
                            </div>
                            <div className={`absolute top-full left-1/2 -translate-x-1/2 mt-2 w-48 p-2 bg-slate-800 text-white text-[10px] font-medium rounded shadow-lg transition-opacity pointer-events-none text-center ${activeTooltip === el.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                              Your image has low resolution and might look blurry when printed.
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-800"></div>
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  } else if (el.type === 'drawing') {
                    elementContent = (
                      <div key={el.id} style={baseStyle} onPointerDown={(e) => handlePointerDown(e, el.id, 'move')}>
                        <div style={contentWrapperStyle}>
                          <svg viewBox={`0 0 ${el.origWidth || el.width} ${el.origHeight || el.height}`} preserveAspectRatio="none" style={{width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none'}}>
                            <polyline points={el.points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={el.stroke} strokeWidth={el.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </div>
                      </div>
                    );
                  } else if (el.type === 'pattern') {
                    const baseSize = el.patternSize || 150;
                    const scaledPatternSize = baseSize * (el.patternScale || 1) * zoomLevel;
                    elementContent = (
                      <div key={el.id} style={baseStyle} onPointerDown={(e) => handlePointerDown(e, el.id, 'move')}>
                        <div style={{ ...contentWrapperStyle, backgroundImage: `url("${el.src}")`, backgroundRepeat: 'repeat', backgroundSize: `${scaledPatternSize}px ${scaledPatternSize}px` }} />
                      </div>
                    );
                  }
                  return elementContent;
                })}

                {dragAction?.type === 'drawing' && dragAction.points?.length > 0 && (
                  <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 9999 }}>
                    <svg viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`} style={{width: '100%', height: '100%', overflow: 'visible'}}>
                      <polyline
                        points={dragAction.points.map(p => `${p.x},${p.y}`).join(' ')}
                        fill="none" stroke={drawSettings.color} strokeWidth={drawSettings.width}
                        strokeLinecap="round" strokeLinejoin="round" opacity={drawSettings.opacity}
                      />
                    </svg>
                  </div>
                )}
              </div> 

              {!isExporting && (
                <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible', zIndex: 9999 }}>

                  {alignmentGuides.map((guide, idx) => {
                    if (guide.orientation === 'vertical') {
                      const xPos = Math.round(guide.position * zoomLevel);
                      const yStart = Math.round(guide.start * zoomLevel);
                      const yEnd = Math.round(guide.end * zoomLevel);
                      return (
                        <div
                          key={`v-${idx}-${guide.position}`}
                          style={{
                            position: 'absolute',
                            left: `${xPos}px`,
                            top: `${yStart}px`,
                            width: '1px',
                            height: `${Math.max(1, yEnd - yStart)}px`,
                            backgroundColor: '#00bcd4',
                            pointerEvents: 'none',
                            zIndex: 1100,
                          }}
                        />
                      );
                    } else {
                      const yPos = Math.round(guide.position * zoomLevel);
                      const xStart = Math.round(guide.start * zoomLevel);
                      const xEnd = Math.round(guide.end * zoomLevel);
                      return (
                        <div
                          key={`h-${idx}-${guide.position}`}
                          style={{
                            position: 'absolute',
                            left: `${xStart}px`,
                            top: `${yPos}px`,
                            width: `${Math.max(1, xEnd - xStart)}px`,
                            height: '1px',
                            backgroundColor: '#00bcd4',
                            pointerEvents: 'none',
                            zIndex: 1100,
                          }}
                        />
                      );
                    }
                  })}
                  
                  {(() => {
                    const cropEl = croppingId ? elements.find(el => el.id === croppingId && !el.hidden && !el.isTemplate && !el.locked) : null;
                    if (!cropEl) return null;

                    const { visL, visR, visT, visB } = getVisualCrop(cropEl);
                    const boxW = cropEl.width * zoomLevel;
                    const boxH = cropEl.height * zoomLevel;
                    const cropLeftPx = (visL / 100) * boxW;
                    const cropTopPx = (visT / 100) * boxH;
                    const cropWidthPx = Math.max(12, ((100 - visL - visR) / 100) * boxW);
                    const cropHeightPx = Math.max(12, ((100 - visT - visB) / 100) * boxH);
                    const isMobileUI = typeof window !== 'undefined' && window.innerWidth < 768;
                    const hitSize = isMobileUI ? 36 : 22;

                    return (
                      <div
                        style={{
                          position: 'absolute',
                          left: cropEl.x * zoomLevel,
                          top: cropEl.y * zoomLevel,
                          width: boxW,
                          height: boxH,
                          transform: `rotate(${cropEl.rotation || 0}deg)`,
                          transformOrigin: 'center center',
                          pointerEvents: 'none',
                          zIndex: 1200,
                        }}
                      >
                        <div style={{ position: 'absolute', inset: 0, border: '1px dashed rgba(100,116,139,0.5)' }} />

                        <div
                          onPointerDown={(e) => handleCropPointerDown(e, cropEl, 'move')}
                          style={{
                            position: 'absolute',
                            left: cropLeftPx,
                            top: cropTopPx,
                            width: cropWidthPx,
                            height: cropHeightPx,
                            border: '2px solid #2563eb',
                            boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
                            cursor: 'move',
                            pointerEvents: 'auto',
                            touchAction: 'none',
                          }}
                        >
                          <div style={{ position: 'absolute', left: '33.33%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.65)', pointerEvents: 'none' }} />
                          <div style={{ position: 'absolute', left: '66.66%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.65)', pointerEvents: 'none' }} />
                          <div style={{ position: 'absolute', top: '33.33%', left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.65)', pointerEvents: 'none' }} />
                          <div style={{ position: 'absolute', top: '66.66%', left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.65)', pointerEvents: 'none' }} />

                          {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(pos => {
                            const isCornerHandle = pos.length === 2;
                            const style = {
                              position: 'absolute',
                              width: hitSize,
                              height: hitSize,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: `${pos}-resize`,
                              pointerEvents: 'auto',
                              touchAction: 'none',
                              zIndex: 30,
                            };
                            if (pos.includes('n')) style.top = -hitSize / 2;
                            if (pos.includes('s')) style.bottom = -hitSize / 2;
                            if (!pos.includes('n') && !pos.includes('s')) { style.top = '50%'; style.marginTop = -hitSize / 2; }
                            if (pos.includes('w')) style.left = -hitSize / 2;
                            if (pos.includes('e')) style.right = -hitSize / 2;
                            if (!pos.includes('w') && !pos.includes('e')) { style.left = '50%'; style.marginLeft = -hitSize / 2; }

                            const pillW = isCornerHandle ? (isMobileUI ? 18 : 12) : (pos === 'n' || pos === 's' ? (isMobileUI ? 24 : 16) : (isMobileUI ? 8 : 5));
                            const pillH = isCornerHandle ? (isMobileUI ? 18 : 12) : (pos === 'e' || pos === 'w' ? (isMobileUI ? 24 : 16) : (isMobileUI ? 8 : 5));

                            return (
                              <div key={pos} onPointerDown={(e) => handleCropPointerDown(e, cropEl, pos)} style={style}>
                                <div
                                  style={{
                                    width: pillW,
                                    height: pillH,
                                    backgroundColor: '#ffffff',
                                    border: '2px solid #2563eb',
                                    borderRadius: isCornerHandle ? '4px' : '999px',
                                    boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                                  }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {(() => {
                    const selectedEls = elements.filter(el => selectedIds.includes(el.id) && !el.hidden && !el.isTemplate && !el.locked);
                    if (selectedEls.length === 0 || activeTool === 'draw' || croppingId) return null;

                    const isSingle = selectedEls.length === 1;
                    const singleEl = isSingle ? selectedEls[0] : null;
                    const boxRotation = isSingle ? (singleEl.rotation || 0) : 0;

                    let boxX, boxY, boxW, boxH;
                    if (isSingle) {
                      boxX = singleEl.x * zoomLevel;
                      boxY = singleEl.y * zoomLevel;
                      boxW = singleEl.width * zoomLevel;
                      boxH = singleEl.height * zoomLevel;
                    } else {
                      const boundsList = selectedEls.map(getElementRotatedBounds);
                      const minX = Math.min(...boundsList.map(b => b.minX));
                      const minY = Math.min(...boundsList.map(b => b.minY));
                      const maxX = Math.max(...boundsList.map(b => b.maxX));
                      const maxY = Math.max(...boundsList.map(b => b.maxY));
                      boxX = minX * zoomLevel;
                      boxY = minY * zoomLevel;
                      boxW = (maxX - minX) * zoomLevel;
                      boxH = (maxY - minY) * zoomLevel;
                    }

                    const isMobileUI = typeof window !== 'undefined' && window.innerWidth < 768;
                    const grabThickness = isMobileUI ? 28 : 14;
                    const grabOffset = -grabThickness / 2;
                    const handleSize = isMobileUI ? 22 : 10;
                    const representativeId = selectedEls[0].id;

                    return (
                      <div style={{
                        position: 'absolute', left: boxX, top: boxY,
                        width: boxW, height: boxH,
                        transform: `rotate(${boxRotation}deg)`,
                        transformOrigin: 'center center',
                        outline: '2px solid #3b82f6', pointerEvents: 'none', zIndex: 1000
                      }}>
                        <div onPointerDown={(e) => handlePointerDown(e, representativeId, 'move')} style={{ position: 'absolute', top: grabOffset, left: grabOffset, right: grabOffset, height: grabThickness, cursor: 'move', pointerEvents: 'auto' }} title="Drag outline to move" />
                        <div onPointerDown={(e) => handlePointerDown(e, representativeId, 'move')} style={{ position: 'absolute', bottom: grabOffset, left: grabOffset, right: grabOffset, height: grabThickness, cursor: 'move', pointerEvents: 'auto' }} title="Drag outline to move" />
                        <div onPointerDown={(e) => handlePointerDown(e, representativeId, 'move')} style={{ position: 'absolute', top: grabOffset, bottom: grabOffset, left: grabOffset, width: grabThickness, cursor: 'move', pointerEvents: 'auto' }} title="Drag outline to move" />
                        <div onPointerDown={(e) => handlePointerDown(e, representativeId, 'move')} style={{ position: 'absolute', top: grabOffset, bottom: grabOffset, right: grabOffset, width: grabThickness, cursor: 'move', pointerEvents: 'auto' }} title="Drag outline to move" />

                        {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(pos => {
                          const baseAngles = { 'n': 0, 'ne': 45, 'e': 90, 'se': 135, 's': 180, 'sw': 225, 'w': 270, 'nw': 315 };
                          const cursorAngles = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
                          const cursorIndex = Math.round(((baseAngles[pos] + boxRotation) % 360 + 360) % 360 / 45) % 8;
                          const dynamicCursor = `${cursorAngles[cursorIndex]}-resize`;

                          const style = {
                            position: 'absolute', width: handleSize, height: handleSize, backgroundColor: '#fff',
                            border: '2px solid #3b82f6', borderRadius: pos.length === 1 ? '0%' : '50%', 
                            cursor: dynamicCursor, zIndex: 20, pointerEvents: 'auto'
                          };
                          if (pos.includes('n')) style.top = -handleSize / 2;
                          if (pos.includes('s')) style.bottom = -handleSize / 2;
                          if (!pos.includes('n') && !pos.includes('s')) { style.top = '50%'; style.marginTop = -handleSize / 2; }
                          if (pos.includes('w')) style.left = -handleSize / 2;
                          if (pos.includes('e')) style.right = -handleSize / 2;
                          if (!pos.includes('w') && !pos.includes('e')) { style.left = '50%'; style.marginLeft = -handleSize / 2; }
                          return <div key={pos} onPointerDown={(e) => handlePointerDown(e, representativeId, 'resize', pos)} style={style} />;
                        })}
                        
                        {isSingle && (
                          <>
                            <div style={{ position: 'absolute', top: isMobileUI ? -40 : -23, left: '50%', marginLeft: -0.5, width: 1, height: isMobileUI ? 40 : 23, backgroundColor: '#3b82f6', pointerEvents: 'none', zIndex: 19 }} />
                            <div
                              onPointerDown={(e) => handlePointerDown(e, representativeId, 'rotate')}
                              style={{ 
                                position: 'absolute', top: isMobileUI ? -64 : -35, left: '50%', marginLeft: isMobileUI ? -16 : -12, 
                                width: isMobileUI ? 32 : 24, height: isMobileUI ? 32 : 24, backgroundColor: '#ffffff', border: '2px solid #3b82f6', 
                                borderRadius: '50%', cursor: 'grab', zIndex: 20, pointerEvents: 'auto', 
                                display: 'flex', alignItems: 'center', justifyContent: 'center', 
                                boxShadow: '0 2px 4px rgba(0,0,0,0.15)', color: '#3b82f6' 
                              }}
                            >
                              <RotateCw size={isMobileUI ? 18 : 14} strokeWidth={2.5} />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {selectionBox && (
                    <div style={{
                        position: 'absolute', border: '1px solid #3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)',
                        left: Math.min(selectionBox.startX, selectionBox.endX) * zoomLevel, top: Math.min(selectionBox.startY, selectionBox.endY) * zoomLevel,
                        width: Math.abs(selectionBox.endX - selectionBox.startX) * zoomLevel, height: Math.abs(selectionBox.endY - selectionBox.startY) * zoomLevel,
                        pointerEvents: 'none'
                    }} />
                  )}
                </div>
              )}

            </div>
          </div>
        </div>
      </main>

      <aside 
        className={`fixed md:relative inset-y-0 right-0 w-[85vw] max-w-[310px] md:w-68 bg-white border-l border-slate-200 flex flex-col shadow-2xl md:shadow-sm z-50 transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isMobileLayersOpen ? 'translate-x-0' : 'translate-x-full md:translate-x-0'}`}
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))', paddingBottom: '12px' }}
      >
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="text-slate-500" size={16} />
            <h2 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Layers</h2>
            {displayLayers.length > 0 && (
              <span className="text-[10px] font-semibold bg-slate-200/80 text-slate-600 px-1.5 py-0.5 rounded-full">
                {displayLayers.length}
              </span>
            )}
          </div>
          <button className="md:hidden p-1.5 text-slate-400 bg-white rounded-md border shadow-sm active:scale-95 transition-transform" onClick={() => setIsMobileLayersOpen(false)}><X size={18}/></button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y p-3 space-y-2 pb-24 md:pb-4">
          {displayLayers.map((el, displayIdx) => {
            const isChecked = selectedIds.includes(el.id);
            const isRenaming = renamingLayerId === el.id;
            const canMoveUp = displayIdx > 0;
            const canMoveDown = displayIdx < displayLayers.length - 1;

            // Smooth GPU-accelerated drag offset during active pointer reorder
            const isDraggingThis = layerDragState?.id === el.id;
            let translateY = 0;
            if (layerDragState) {
              const { startIdx, hoverIdx, startY, currentY, itemRects } = layerDragState;
              const shiftStep = (itemRects[startIdx]?.height || 68) + 8;
              if (isDraggingThis) {
                translateY = currentY - startY;
              } else if (startIdx < hoverIdx && displayIdx > startIdx && displayIdx <= hoverIdx) {
                translateY = -shiftStep;
              } else if (startIdx > hoverIdx && displayIdx >= hoverIdx && displayIdx < startIdx) {
                translateY = shiftStep;
              }
            }

            return (
              <div 
                key={el.id}
                ref={(node) => { layerItemRefs.current[el.id] = node; }}
                style={{
                  transform: isDraggingThis
                    ? `translate3d(0, ${translateY}px, 0) scale(1.02)`
                    : `translate3d(0, ${translateY}px, 0)`,
                  transition: isDraggingThis
                    ? 'box-shadow 150ms ease, border-color 150ms ease'
                    : 'transform 180ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms ease, border-color 150ms ease',
                  zIndex: isDraggingThis ? 40 : 1,
                }}
                onClick={(e) => { 
                  if (isRenaming || el.locked || activeTool === 'draw') return;
                  if (e.shiftKey || e.metaKey || e.ctrlKey) {
                    setSelectedIds(prev => 
                      prev.includes(el.id) 
                        ? prev.filter(id => id !== el.id) 
                        : [...prev, el.id]
                    );
                  } else {
                    setSelectedIds([el.id]);
                  }
                }}
                className={`relative flex flex-col gap-2 p-2 rounded-xl border select-none ${isDraggingThis ? 'bg-white border-blue-400 shadow-xl ring-2 ring-blue-400/30' : isChecked ? 'bg-blue-50/90 border-blue-300 shadow-sm' : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/80'} ${el.locked ? 'opacity-75 bg-slate-50 border-dashed' : ''}`}
              >
                <div className="flex items-center gap-1.5 overflow-hidden justify-between">
                  <div className="flex items-center gap-1.5 overflow-hidden flex-1">
                    <div
                      onPointerDown={(e) => handleLayerPointerDown(e, el.id, displayIdx, displayLayers)}
                      onPointerMove={handleLayerPointerMove}
                      onPointerUp={handleLayerPointerUp}
                      onPointerCancel={handleLayerPointerUp}
                      onClick={(e) => e.stopPropagation()}
                      style={{ touchAction: 'none' }}
                      className="p-1.5 -ml-1 text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing rounded-md hover:bg-slate-100 shrink-0"
                      title="Drag to reorder layer"
                    >
                      <GripVertical size={15} />
                    </div>
                    {el.type === 'image' ? <ImageIcon size={14} className="text-slate-400 shrink-0" /> : el.type === 'text' ? <Type size={14} className="text-slate-400 shrink-0" /> : el.type === 'qr' ? <QrCode size={14} className="text-slate-400 shrink-0" /> : el.type === 'drawing' ? <Pencil size={14} className="text-slate-400 shrink-0" /> : el.type === 'pattern' ? <LayoutGrid size={14} className="text-slate-400 shrink-0" /> : <Square size={14} className="text-slate-400 shrink-0" />}
                    {isRenaming ? (
                      <input
                        type="text"
                        autoFocus
                        value={renamingLayerValue}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setRenamingLayerValue(e.target.value)}
                        onBlur={commitLayerRename}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitLayerRename();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelLayerRename();
                          }
                        }}
                        placeholder="Layer name"
                        className="w-full min-w-0 text-[16px] md:text-[11px] font-medium text-slate-800 bg-white border border-blue-400 rounded px-1.5 py-0.5 outline-none ring-2 ring-blue-500/20 select-text"
                      />
                    ) : (
                      <span
                        onDoubleClick={(e) => startRenamingLayer(el, e)}
                        title="Double-click or tap rename icon to rename layer"
                        className="text-[11px] font-medium truncate text-slate-700 cursor-text"
                      >
                        {el.name}
                      </span>
                    )}
                  </div>

                  {isRenaming ? (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => { e.stopPropagation(); commitLayerRename(); }}
                        className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 active:scale-90 transition-all"
                        title="Save Name"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => { e.stopPropagation(); cancelLayerRename(); }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 active:scale-90 transition-all"
                        title="Cancel"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      {isChecked && <span className="w-2 h-2 rounded-full bg-blue-600 mr-1"></span>}
                      <button
                        type="button"
                        disabled={!canMoveUp}
                        onClick={(e) => { e.stopPropagation(); moveLayers(el.id, 'up'); }}
                        className={`p-1.5 rounded-md transition-all ${canMoveUp ? 'text-slate-600 hover:text-blue-600 hover:bg-blue-100/70 active:scale-90' : 'text-slate-200 cursor-not-allowed'}`}
                        title="Move Layer Up (Bring Forward)"
                      >
                        <ChevronUp size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveDown}
                        onClick={(e) => { e.stopPropagation(); moveLayers(el.id, 'down'); }}
                        className={`p-1.5 rounded-md transition-all ${canMoveDown ? 'text-slate-600 hover:text-blue-600 hover:bg-blue-100/70 active:scale-90' : 'text-slate-200 cursor-not-allowed'}`}
                        title="Move Layer Down (Send Backward)"
                      >
                        <ChevronDown size={15} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between bg-slate-100/70 p-1 rounded-lg border border-slate-200/60">
                  <button onClick={(e) => { e.stopPropagation(); toggleLayerProperty(el.id, 'hidden'); }} className={`p-1.5 rounded-md transition-colors ${el.hidden ? 'text-slate-400 hover:text-slate-600' : 'text-blue-600 hover:bg-blue-100'}`} title={el.hidden ? 'Show Layer' : 'Hide Layer'}>
                    {el.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => startRenamingLayer(el, e)}
                      className={`p-1.5 rounded-md transition-colors ${isRenaming ? 'text-blue-600 bg-white shadow-xs' : 'text-slate-400 hover:text-blue-600 hover:bg-white'}`}
                      title="Rename Layer"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); toggleLayerProperty(el.id, 'locked'); if (!el.locked && selectedIds.includes(el.id)) setSelectedIds(selectedIds.filter(id => id !== el.id)); }} className={`p-1.5 rounded-md transition-colors ${el.locked ? 'text-orange-500 hover:bg-orange-50' : 'text-slate-400 hover:bg-white'}`} title={el.locked ? 'Unlock Layer' : 'Lock Layer'}>
                      {el.locked ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); duplicateElement(el.id); }} className="p-1.5 rounded-md transition-colors text-slate-400 hover:text-emerald-600 hover:bg-white" title="Duplicate Layer">
                      <Copy size={13} />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); updateElementsState(elements.filter(current => current.id !== el.id)); setSelectedIds(selectedIds.filter(id => id !== el.id)); }} className="p-1.5 rounded-md transition-colors text-slate-400 hover:text-red-600 hover:bg-white" title="Delete Layer">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {displayLayers.length === 0 && (
            <div className="text-center p-6 border-2 border-dashed border-slate-200 rounded-xl mt-4">
              <Layers className="mx-auto text-slate-300 mb-2" size={20} />
              <p className="text-[10px] text-slate-400 font-medium">Your layers will appear here</p>
            </div>
          )}
        </div>
      </aside>

      {isMobilePropertiesOpen && (
        <div className="md:hidden fixed bottom-24 left-3 right-3 max-h-[55vh] h-auto bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 flex flex-col overflow-hidden animate-smooth-sheet">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
            <div className="flex items-center gap-2">
              <Sliders size={16} className="text-blue-600" />
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Properties {selectedElement ? <span className="bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded text-[9px] capitalize ml-1">{selectedElement.type}</span> : ''}
              </h3>
            </div>
            <button onClick={() => setIsMobilePropertiesOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full bg-white border shadow-sm active:scale-95 transition-transform">
              <X size={16} />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y">
            {renderPropertiesContent()}
          </div>
        </div>
      )}

      <div 
        className="md:hidden fixed bottom-3 left-3 right-3 bg-white/95 backdrop-blur border border-slate-200 rounded-2xl shadow-xl flex items-center justify-around z-40 h-16 px-2"
        style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <button onClick={() => { setIsMobileToolsOpen(!isMobileToolsOpen); setIsMobileLayersOpen(false); setIsMobilePropertiesOpen(false); }} className={`flex flex-col items-center justify-center p-2 w-24 rounded-xl transition-all active:scale-95 ${isMobileToolsOpen ? 'text-blue-600 bg-blue-50 font-semibold' : 'text-slate-500 hover:bg-slate-50'}`}>
          <Palette size={20} />
          <span className="text-[9px] mt-1 font-bold tracking-wider uppercase">Tools</span>
        </button>
        <button onClick={() => { setIsMobilePropertiesOpen(!isMobilePropertiesOpen); setIsMobileToolsOpen(false); setIsMobileLayersOpen(false); }} className={`flex flex-col items-center justify-center p-2 w-24 rounded-xl transition-all active:scale-95 ${isMobilePropertiesOpen ? 'text-blue-600 bg-blue-50 font-semibold' : 'text-slate-500 hover:bg-slate-50'}`}>
          <Sliders size={20} />
          <span className="text-[9px] mt-1 font-bold tracking-wider uppercase">Properties</span>
        </button>
        <button onClick={() => { setIsMobileLayersOpen(!isMobileLayersOpen); setIsMobileToolsOpen(false); setIsMobilePropertiesOpen(false); }} className={`flex flex-col items-center justify-center p-2 w-24 rounded-xl transition-all active:scale-95 ${isMobileLayersOpen ? 'text-blue-600 bg-blue-50 font-semibold' : 'text-slate-500 hover:bg-slate-50'}`}>
          <Layers size={20} />
          <span className="text-[9px] mt-1 font-bold tracking-wider uppercase">Layers</span>
        </button>
      </div>

    </div>
  );
}