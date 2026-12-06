(() => {
  'use strict';

  // -----------------------------
  // Malzeme Sabitleri
  // -----------------------------
  const PLASTER_KG_PER_M2 = 25;         // 1 m² duvar yüzeyinde 2,5 cm kalınlık için 25 kg alçı
  const PAINT_INT_L_PER_M2 = 0.1;       // İç cephe tek kat: 0,1 L / m²
  const PAINT_EXT_L_PER_M2 = 0.15;      // Dış cephe tek kat: 0,15 L / m²
  const BRICK_10_VOL_M3 = 0.00361;      // 10'luk tuğla dış hacmi: 0,00361 m³
  const BRICK_20_VOL_M3 = 0.016;        // 20'lik tuğla dış hacmi: 0,016 m³

  // -----------------------------
  // Duvar Yüzey Tipleri (İç-İç / İç-Dış / Dış-Dış)
  // -----------------------------
  const SURFACE_MODES = {
    int_int: {
      label: 'İç - İç',
      intFaces: 2,
      extFaces: 0,
      desc: '2 yüz iç cephe boyası (0,10 L/m²)',
    },
    int_ext: {
      label: 'İç - Dış',
      intFaces: 1,
      extFaces: 1,
      desc: '1 yüz iç (0,10 L/m²) + 1 yüz dış (0,15 L/m²)',
    },
    ext_ext: {
      label: 'Dış - Dış',
      intFaces: 0,
      extFaces: 2,
      desc: '2 yüz dış cephe boyası (0,15 L/m²)',
    },
  };

  // -----------------------------
  // Öğe Görsel Tanımları
  // -----------------------------
  const ITEM_STYLES = {
    reference:    { label: 'Referans Duvar', short: 'REF', color: '#9333ea', dotClass: 'dot-reference' },
    wall:         { label: 'Duvar',          short: 'D',   color: '#dc2626', dotClass: 'dot-wall' },
    column:       { label: 'Kolon',          short: 'KL',  color: '#334155', dotClass: 'dot-column' },
    column_round: { label: 'Yuvarlak Kolon', short: 'KL',  color: '#334155', dotClass: 'dot-column-round' },
    beam:         { label: 'Kiriş',          short: 'KR',  color: '#d97706', dotClass: 'dot-beam' },
    slab:         { label: 'Döşeme',         short: 'DŞ',  color: '#0d9488', dotClass: 'dot-slab' },
    door:         { label: 'Kapı',           short: 'K',   color: '#16a34a', dotClass: 'dot-door' },
    window:       { label: 'Pencere',        short: 'P',   color: '#0284c7', dotClass: 'dot-window' },
  };

  // -----------------------------
  // Uygulama Durumu
  // -----------------------------
  const state = {
    image: null,
    imageName: '',
    // 'reference' | 'wall' | 'column' | 'beam' | 'slab' | 'door' | 'window' | 'select' | 'eraser' | 'pan'
    tool: 'reference',
    orthoLock: true,
    snapCorners: true,
    showLabels: true,
    penWidth: 4,
    imageOpacity: 0.85,

    /*
      Çizilen Öğeler:
      - Duvar / Referans:
        { id, kind: 'reference' | 'wall', points: [p1, p2], surfaceType: 'int_int'|'int_ext'|'ext_ext',
          thicknessCm, brickType: '10'|'20', heightM: null|number, customLengthM: null|number }
      - Kolon (2 noktalı çizgi — tuğladan düşülür, alçı & boyaya dahil + 30x60 cm standart beton kesiti):
        { id, kind: 'column', points: [p1, p2], surfaceType: 'int_int'|'int_ext'|'ext_ext',
          linkedWallId: null|number, deductMode: 'wall'|'auto'|'none',
          heightM: null|number, customLengthM: null|number,
          sectionWidthCm: null|number, sectionDepthCm: null|number }
      - Kiriş (2 noktalı çizgi — 30x60 cm standart beton kesiti):
        { id, kind: 'beam', points: [p1, p2], widthCm: null|number, heightCm: null|number, customLengthM: null|number }
      - Döşeme (2 çapraz köşeli dikdörtgen — 12 cm standart kalınlık):
        { id, kind: 'slab', points: [p1, p2], thicknessCm: null|number,
          customWidthM: null|number, customLengthM: null|number, customAreaM2: null|number }
      - Kapı / Pencere:
        { id, kind: 'door' | 'window', points: [p1, p2], linkedWallId: null|number,
          heightM: null|number, customLengthM: null|number }
    */
    items: [],
    nextId: 1,
    undoStack: [],
    redoStack: [],

    // Kalibrasyon & Varsayılan Ölçüler
    refLength: null,
    refUnit: 'cm',
    includeRefInWalls: true,
    wallHeightM: 2.8,
    columnHeightM: 2.8,
    defaultWallThicknessCm: 20,
    defaultWallSurface: 'int_ext',
    doorHeightM: 2.1,
    windowHeightM: 1.4,
    paintCoats: 1,
    deductOpenings: true,

    // Betonarme Varsayılanları (Ayarlanabilir)
    defaultColumnWidthCm: 30,
    defaultColumnDepthCm: 60,
    defaultRoundColDiaCm: 40,
    defaultBeamWidthCm: 30,
    defaultBeamHeightCm: 60,
    defaultSlabThicknessCm: 12,
    deductSlabFromBeam: false,

    // Görünüm (Zoom & Pan)
    view: {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    },

    // 2 Noktalı Çizim & Etkileşim Durumu
    pendingFirstPoint: null,
    cursorImgPoint: null,
    snapPoint: null,
    selectedItemId: null,
    hoveredItemId: null,
    listHoveredItemId: null,
    drawerOpen: false,
    userDismissedDrawer: false,

    isPanning: false,
    spacePressed: false,
    shiftPressed: false,
    panStartScreen: null,
    panStartOffset: null,
  };

  // -----------------------------
  // DOM Referansları
  // -----------------------------
  const canvas = document.getElementById('planCanvas');
  const ctx = canvas.getContext('2d');
  const canvasStage = document.getElementById('canvasStage');
  const emptyState = document.getElementById('emptyState');
  const stageBanner = document.getElementById('stageBanner');
  const zoomControls = document.getElementById('zoomControls');
  const toastEl = document.getElementById('toast');

  const imageInput = document.getElementById('imageInput');
  const uploadBtn = document.getElementById('uploadBtn');
  const emptyUploadBtn = document.getElementById('emptyUploadBtn');
  const undoBtn = document.getElementById('undoBtn');
  const redoBtn = document.getElementById('redoBtn');
  const clearBtn = document.getElementById('clearBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const exportPngBtn = document.getElementById('exportPngBtn');
  const cardExportCsvBtn = document.getElementById('cardExportCsvBtn');
  const toggleDrawerBtn = document.getElementById('toggleDrawerBtn');
  const topbarCountBadge = document.getElementById('topbarCountBadge');
  const drawerPullTab = document.getElementById('drawerPullTab');
  const pullTabArrow = document.getElementById('pullTabArrow');
  const pullTabCount = document.getElementById('pullTabCount');
  const editDrawer = document.getElementById('editDrawer');
  const drawerCloseBtn = document.getElementById('drawerCloseBtn');
  const selectedEditorEmpty = document.getElementById('selectedEditorEmpty');

  const toolButtons = document.querySelectorAll('.tool-btn');
  const orthoToggle = document.getElementById('orthoToggle');
  const snapToggle = document.getElementById('snapToggle');
  const showLabelsToggle = document.getElementById('showLabelsToggle');
  const penWidthSlider = document.getElementById('penWidthSlider');
  const penWidthValue = document.getElementById('penWidthValue');
  const opacitySlider = document.getElementById('opacitySlider');
  const opacityValue = document.getElementById('opacityValue');

  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const fitBtn = document.getElementById('fitBtn');
  const zoomLevelText = document.getElementById('zoomLevelText');

  const scaleStatusBadge = document.getElementById('scaleStatusBadge');
  const refLineInfo = document.getElementById('refLineInfo');
  const refLengthInput = document.getElementById('refLengthInput');
  const refUnitSelect = document.getElementById('refUnitSelect');
  const includeRefInWalls = document.getElementById('includeRefInWalls');
  const scaleMetaText = document.getElementById('scaleMetaText');

  const selectedEditorCard = document.getElementById('selectedEditorCard');
  const editorTitle = document.getElementById('editorTitle');
  const editorBody = document.getElementById('editorBody');
  const editorDeleteBtn = document.getElementById('editorDeleteBtn');
  const editorCloseBtn = document.getElementById('editorCloseBtn');

  const wallHeightInput = document.getElementById('wallHeightInput');
  const columnHeightInput = document.getElementById('columnHeightInput');
  const defaultWallThicknessInput = document.getElementById('defaultWallThicknessInput');
  const defaultWallSurfaceSelect = document.getElementById('defaultWallSurfaceSelect');
  const doorHeightInput = document.getElementById('doorHeightInput');
  const windowHeightInput = document.getElementById('windowHeightInput');
  const paintCoatsInput = document.getElementById('paintCoatsInput');
  const deductOpeningsToggle = document.getElementById('deductOpeningsToggle');
  const defaultColWidthInput = document.getElementById('defaultColWidthInput');
  const defaultColDepthInput = document.getElementById('defaultColDepthInput');
  const defaultRoundColDiaInput = document.getElementById('defaultRoundColDiaInput');
  const defaultBeamWidthInput = document.getElementById('defaultBeamWidthInput');
  const defaultBeamHeightInput = document.getElementById('defaultBeamHeightInput');
  const defaultSlabThicknessInput = document.getElementById('defaultSlabThicknessInput');
  const deductSlabFromBeamToggle = document.getElementById('deductSlabFromBeamToggle');

  const copySummaryBtn = document.getElementById('copySummaryBtn');
  const totalWallLengthVal = document.getElementById('totalWallLengthVal');
  const wallSplitLenSub = document.getElementById('wallSplitLenSub');
  const netWallVolumeVal = document.getElementById('netWallVolumeVal');
  const netWallAreaSub = document.getElementById('netWallAreaSub');

  const wallSurfaceBreakdownVal = document.getElementById('wallSurfaceBreakdownVal');
  const columnCountVal = document.getElementById('columnCountVal');
  const columnSummaryVal = document.getElementById('columnSummaryVal');
  const beamCountVal = document.getElementById('beamCountVal');
  const beamSummaryVal = document.getElementById('beamSummaryVal');
  const slabCountVal = document.getElementById('slabCountVal');
  const slabSummaryVal = document.getElementById('slabSummaryVal');
  const doorCountVal = document.getElementById('doorCountVal');
  const doorSummaryVal = document.getElementById('doorSummaryVal');
  const windowCountVal = document.getElementById('windowCountVal');
  const windowSummaryVal = document.getElementById('windowSummaryVal');

  const concreteStdNote = document.getElementById('concreteStdNote');
  const concreteColVal = document.getElementById('concreteColVal');
  const concreteBeamVal = document.getElementById('concreteBeamVal');
  const concreteSlabVal = document.getElementById('concreteSlabVal');
  const totalConcreteVal = document.getElementById('totalConcreteVal');

  const brick10Val = document.getElementById('brick10Val');
  const brick20Val = document.getElementById('brick20Val');
  const plasterAreaVal = document.getElementById('plasterAreaVal');
  const plasterKgVal = document.getElementById('plasterKgVal');
  const paintCoatNote = document.getElementById('paintCoatNote');
  const intPaintVal = document.getElementById('intPaintVal');
  const extPaintVal = document.getElementById('extPaintVal');
  const totalPaintVal = document.getElementById('totalPaintVal');

  const strokeCountBadge = document.getElementById('strokeCountBadge');
  const strokeListEl = document.getElementById('strokeList');

  // -----------------------------
  // Yardımcı Matematik & Formatlama
  // -----------------------------
  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function parseNum(raw) {
    if (raw === null || raw === undefined) return NaN;
    return parseFloat(String(raw).trim().replace(',', '.'));
  }

  function dist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function getItemStyle(item) {
    if (item.kind === 'column' && item.shape === 'round') {
      return ITEM_STYLES.column_round;
    }
    return ITEM_STYLES[item.kind] || ITEM_STYLES.wall;
  }

  function getSurfaceMode(surfaceType) {
    return SURFACE_MODES[surfaceType] || SURFACE_MODES.int_ext;
  }

  function getLinePixelLength(item) {
    if (!item.points || item.points.length < 2) return 0;
    return dist(item.points[0], item.points[1]);
  }

  function getRectBounds(points) {
    const x1 = Math.min(points[0].x, points[1].x);
    const y1 = Math.min(points[0].y, points[1].y);
    const x2 = Math.max(points[0].x, points[1].x);
    const y2 = Math.max(points[0].y, points[1].y);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
  }

  function getCircleBounds(points) {
    const cx = (points[0].x + points[1].x) / 2;
    const cy = (points[0].y + points[1].y) / 2;
    const d = dist(points[0], points[1]);
    return { cx, cy, d, r: d / 2 };
  }

  function pointToSegmentDistance(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return dist(p, a);
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
    t = clamp(t, 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function pointToItemDistance(p, item) {
    if (item.kind === 'column' && item.shape === 'round') {
      const c = getCircleBounds(item.points);
      return Math.max(0, Math.hypot(p.x - c.cx, p.y - c.cy) - c.r);
    }
    if (item.kind === 'slab' || item.kind === 'column') {
      const r = getRectBounds(item.points);
      const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
      const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
      return Math.hypot(dx, dy);
    }
    return pointToSegmentDistance(p, item.points[0], item.points[1]);
  }

  function formatMeters(m) {
    return `${m.toFixed(2)} m`;
  }

  function formatArea(m2) {
    return `${m2.toFixed(2)} m²`;
  }

  function formatVolume(m3) {
    if (m3 > 0 && m3 < 1) return `${m3.toFixed(3)} m³`;
    return `${m3.toFixed(2)} m³`;
  }

  function formatInt(n) {
    return Math.round(n).toLocaleString('tr-TR');
  }

  function formatKg(kg) {
    return `${kg.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} kg`;
  }

  function formatLiters(l) {
    return `${l.toFixed(2)} L`;
  }

  // -----------------------------
  // Tuğla Kuralı (KRİTİK GÜVENLİK KONTROLÜ)
  // 20 cm'den ince duvara ASLA 20'lik tuğla döşenemez!
  // -----------------------------
  function getEffectiveBrickType(wall) {
    const t = Number(wall.thicknessCm) || 0;
    if (t < 20) return '10';
    return wall.brickType === '10' ? '10' : '20';
  }

  function getBrickUnitVolume(brickType) {
    return brickType === '20' ? BRICK_20_VOL_M3 : BRICK_10_VOL_M3;
  }

  // -----------------------------
  // Ölçek & Efektif Ölçü Yardımcıları
  // -----------------------------
  function getReferenceItem() {
    return state.items.find((it) => it.kind === 'reference') || null;
  }

  function getReferenceMeters() {
    if (!Number.isFinite(state.refLength) || state.refLength <= 0) return null;
    return state.refUnit === 'cm' ? state.refLength / 100 : state.refLength;
  }

  function getMetersPerPixel() {
    const refItem = getReferenceItem();
    const refMeters = getReferenceMeters();
    if (!refItem || !refMeters) return null;
    const refPx = getLinePixelLength(refItem);
    if (refPx <= 0) return null;
    return refMeters / refPx;
  }

  function getEffectiveLengthM(item, mpp) {
    if (item.kind === 'reference') {
      return getReferenceMeters();
    }
    if (Number.isFinite(item.customLengthM) && item.customLengthM > 0) {
      return item.customLengthM;
    }
    if (!mpp) return null;
    return getLinePixelLength(item) * mpp;
  }

  function getEffectiveHeightM(item) {
    if (Number.isFinite(item.heightM) && item.heightM > 0) return item.heightM;
    if (item.kind === 'column') return state.columnHeightM;
    if (item.kind === 'door') return state.doorHeightM;
    if (item.kind === 'window') return state.windowHeightM;
    return state.wallHeightM;
  }

  function getColumnMetrics(col, mpp, linkedWall) {
    const shape = col.shape === 'round' ? 'round' : 'rect';
    const heightM = getEffectiveHeightM(col);
    const surfaceType = SURFACE_MODES[col.surfaceType] ? col.surfaceType : 'int_ext';
    const mode = getSurfaceMode(surfaceType);
    const deductMode = col.deductMode || (col.linkedWallId ? 'wall' : 'none');

    if (shape === 'round') {
      const c = getCircleBounds(col.points);
      const autoDiaCm = mpp ? c.d * mpp * 100 : null;
      const diameterCm = Number.isFinite(col.diameterCm) && col.diameterCm > 0
        ? col.diameterCm
        : (autoDiaCm && autoDiaCm > 0 ? autoDiaCm : Math.max(5, Number(state.defaultRoundColDiaCm) || 40));
      const radiusM = (diameterCm / 100) / 2;
      const concreteVolM3 = Math.PI * radiusM * radiusM * heightM;
      const wallSpanM = diameterCm / 100;
      const lateralAreaM2 = Math.PI * (diameterCm / 100) * heightM;
      const wallDeductAreaM2 = wallSpanM * heightM;

      let intPaintAreaM2 = 0;
      let extPaintAreaM2 = 0;
      if (surfaceType === 'int_int') {
        intPaintAreaM2 = lateralAreaM2;
      } else if (surfaceType === 'ext_ext') {
        extPaintAreaM2 = lateralAreaM2;
      } else {
        intPaintAreaM2 = lateralAreaM2 * 0.5;
        extPaintAreaM2 = lateralAreaM2 * 0.5;
      }

      return {
        shape: 'round',
        heightM,
        surfaceType,
        deductMode,
        widthCm: null,
        depthCm: null,
        autoWidthCm: null,
        autoDepthCm: null,
        diameterCm,
        autoDiaCm,
        concreteVolM3,
        wallSpanM,
        wallDeductAreaM2,
        singleAreaM2: lateralAreaM2 / 2,
        plasterAreaM2: lateralAreaM2,
        intPaintAreaM2,
        extPaintAreaM2,
        measured: true,
      };
    }

    // 2D Dikdörtgen Kolon
    const r = getRectBounds(col.points);
    const autoWidthCm = mpp ? r.w * mpp * 100 : null;
    const autoDepthCm = mpp ? r.h * mpp * 100 : null;
    const widthCm = Number.isFinite(col.sectionWidthCm) && col.sectionWidthCm > 0
      ? col.sectionWidthCm
      : (autoWidthCm && autoWidthCm > 0 ? autoWidthCm : Math.max(5, Number(state.defaultColumnWidthCm) || 30));
    const depthCm = Number.isFinite(col.sectionDepthCm) && col.sectionDepthCm > 0
      ? col.sectionDepthCm
      : (autoDepthCm && autoDepthCm > 0 ? autoDepthCm : Math.max(5, Number(state.defaultColumnDepthCm) || 60));

    const concreteVolM3 = (widthCm / 100) * (depthCm / 100) * heightM;

    let wallSpanM = Math.max(widthCm, depthCm) / 100;
    if (linkedWall && linkedWall.points && linkedWall.points.length >= 2) {
      const wdx = Math.abs(linkedWall.points[1].x - linkedWall.points[0].x);
      const wdy = Math.abs(linkedWall.points[1].y - linkedWall.points[0].y);
      wallSpanM = wdx >= wdy ? widthCm / 100 : depthCm / 100;
    }

    const wallDeductAreaM2 = wallSpanM * heightM;
    let plasterAreaM2 = 0;
    let intPaintAreaM2 = 0;
    let extPaintAreaM2 = 0;

    if (deductMode === 'none') {
      // Bağımsız 4 yüzü açık kolon
      const lateralAreaM2 = 2 * ((widthCm + depthCm) / 100) * heightM;
      plasterAreaM2 = lateralAreaM2;
      if (surfaceType === 'int_int') {
        intPaintAreaM2 = lateralAreaM2;
      } else if (surfaceType === 'ext_ext') {
        extPaintAreaM2 = lateralAreaM2;
      } else {
        intPaintAreaM2 = lateralAreaM2 * 0.5;
        extPaintAreaM2 = lateralAreaM2 * 0.5;
      }
    } else {
      // Duvara gömülü kolon: düşülen duvarın 2 yüzünün yerini alır (çift sayım yok)
      plasterAreaM2 = wallDeductAreaM2 * (mode.intFaces + mode.extFaces);
      intPaintAreaM2 = wallDeductAreaM2 * mode.intFaces;
      extPaintAreaM2 = wallDeductAreaM2 * mode.extFaces;
    }

    return {
      shape: 'rect',
      heightM,
      surfaceType,
      deductMode,
      widthCm,
      depthCm,
      autoWidthCm,
      autoDepthCm,
      diameterCm: null,
      autoDiaCm: null,
      concreteVolM3,
      wallSpanM,
      wallDeductAreaM2,
      singleAreaM2: plasterAreaM2 / 2,
      plasterAreaM2,
      intPaintAreaM2,
      extPaintAreaM2,
      measured: true,
    };
  }

  function getBeamSectionCm(beam) {
    const widthCm = Number.isFinite(beam.widthCm) && beam.widthCm > 0
      ? beam.widthCm
      : Math.max(1, Number(state.defaultBeamWidthCm) || 30);
    const heightCm = Number.isFinite(beam.heightCm) && beam.heightCm > 0
      ? beam.heightCm
      : Math.max(1, Number(state.defaultBeamHeightCm) || 60);
    const slabDeduct = state.deductSlabFromBeam ? Math.max(0, Number(state.defaultSlabThicknessCm) || 0) : 0;
    const effectiveHeightCm = Math.max(0, heightCm - slabDeduct);
    return { widthCm, heightCm, effectiveHeightCm };
  }

  function getSlabMetrics(slab, mpp) {
    const r = getRectBounds(slab.points);
    const autoWidthM = mpp ? r.w * mpp : null;
    const autoLengthM = mpp ? r.h * mpp : null;
    const widthM = Number.isFinite(slab.customWidthM) && slab.customWidthM > 0 ? slab.customWidthM : autoWidthM;
    const lengthM = Number.isFinite(slab.customLengthM) && slab.customLengthM > 0 ? slab.customLengthM : autoLengthM;
    const hasCustomArea = Number.isFinite(slab.customAreaM2) && slab.customAreaM2 > 0;
    const areaM2 = hasCustomArea
      ? slab.customAreaM2
      : (widthM !== null && lengthM !== null ? widthM * lengthM : null);
    const thicknessCm = Number.isFinite(slab.thicknessCm) && slab.thicknessCm > 0
      ? slab.thicknessCm
      : Math.max(1, Number(state.defaultSlabThicknessCm) || 12);
    const volM3 = areaM2 !== null ? areaM2 * (thicknessCm / 100) : 0;
    return {
      widthM,
      lengthM,
      autoWidthM,
      autoLengthM,
      areaM2,
      thicknessCm,
      volM3,
      measured: areaM2 !== null,
      hasCustomArea,
    };
  }

  function isWallCounted(item) {
    return item.kind === 'wall' || (item.kind === 'reference' && state.includeRefInWalls);
  }

  function getAllCountedWalls() {
    return state.items.filter(isWallCounted);
  }

  function getItemDisplayName(item) {
    const counters = { reference: 0, wall: 0, column: 0, beam: 0, slab: 0, door: 0, window: 0 };
    for (const it of state.items) {
      counters[it.kind] = (counters[it.kind] || 0) + 1;
      if (it.id === item.id) {
        if (it.kind === 'reference') return 'Referans Duvar';
        return `${ITEM_STYLES[it.kind].label} #${counters[it.kind]}`;
      }
    }
    return 'Öğe';
  }

  function getItemShortTag(item) {
    const counters = { reference: 0, wall: 0, column: 0, beam: 0, slab: 0, door: 0, window: 0 };
    for (const it of state.items) {
      counters[it.kind] = (counters[it.kind] || 0) + 1;
      if (it.id === item.id) {
        if (it.kind === 'reference') return 'REF';
        return `${ITEM_STYLES[it.kind].short}${counters[it.kind]}`;
      }
    }
    return '';
  }

  // -----------------------------
  // Koordinat Dönüşümleri & Zoom
  // -----------------------------
  function screenToImage(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - state.view.offsetX) / state.view.scale,
      y: (sy - state.view.offsetY) / state.view.scale,
      sx,
      sy,
    };
  }

  function resizeCanvas() {
    const rect = canvasStage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    render();
  }

  function fitImageToView() {
    if (!state.image) return;
    const rect = canvasStage.getBoundingClientRect();
    const pad = 36;
    const availW = Math.max(100, rect.width - pad * 2);
    const availH = Math.max(100, rect.height - pad * 2);
    const scale = Math.min(availW / state.image.naturalWidth, availH / state.image.naturalHeight);
    state.view.scale = clamp(scale, 0.05, 8);
    state.view.offsetX = (rect.width - state.image.naturalWidth * state.view.scale) / 2;
    state.view.offsetY = (rect.height - state.image.naturalHeight * state.view.scale) / 2;
    updateZoomUI();
    render();
  }

  function zoomAt(factor, screenX, screenY) {
    if (!state.image) return;
    const oldScale = state.view.scale;
    const newScale = clamp(oldScale * factor, 0.1, 14);
    const ix = (screenX - state.view.offsetX) / oldScale;
    const iy = (screenY - state.view.offsetY) / oldScale;
    state.view.scale = newScale;
    state.view.offsetX = screenX - ix * newScale;
    state.view.offsetY = screenY - iy * newScale;
    updateZoomUI();
    render();
  }

  function updateZoomUI() {
    zoomLevelText.textContent = `${Math.round(state.view.scale * 100)}%`;
  }

  // -----------------------------
  // Toast Bildirimi
  // -----------------------------
  let toastTimer = null;
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2800);
  }

  // -----------------------------
  // Geçmiş (Undo / Redo)
  // -----------------------------
  function cloneItems(list) {
    return list.map((it) => ({
      ...it,
      points: it.points.map((p) => ({ x: p.x, y: p.y })),
    }));
  }

  function pushHistory() {
    state.undoStack.push(cloneItems(state.items));
    if (state.undoStack.length > 80) state.undoStack.shift();
    state.redoStack = [];
    updateHistoryButtons();
  }

  function undo() {
    if (state.undoStack.length === 0) return;
    state.pendingFirstPoint = null;
    state.redoStack.push(cloneItems(state.items));
    state.items = state.undoStack.pop();
    if (!state.items.some((it) => it.id === state.selectedItemId)) {
      state.selectedItemId = null;
    }
    updateAll();
  }

  function redo() {
    if (state.redoStack.length === 0) return;
    state.pendingFirstPoint = null;
    state.undoStack.push(cloneItems(state.items));
    state.items = state.redoStack.pop();
    if (!state.items.some((it) => it.id === state.selectedItemId)) {
      state.selectedItemId = null;
    }
    updateAll();
  }

  function updateHistoryButtons() {
    undoBtn.disabled = state.undoStack.length === 0;
    redoBtn.disabled = state.redoStack.length === 0;
    clearBtn.disabled = state.items.length === 0;
    exportPngBtn.disabled = !state.image;
    exportCsvBtn.disabled = state.items.length === 0;
  }

  // -----------------------------
  // Düzenleme & Çizimler Çekmecesi (Sağ Panelin Solunda)
  // -----------------------------
  function setDrawerOpen(open, isManualClose = false) {
    state.drawerOpen = Boolean(open);
    if (isManualClose && !open) {
      state.userDismissedDrawer = true;
    } else if (open) {
      state.userDismissedDrawer = false;
    }
    editDrawer.classList.toggle('open', state.drawerOpen);
    canvasStage.classList.toggle('drawer-open', state.drawerOpen);
    toggleDrawerBtn.classList.toggle('active', state.drawerOpen);
    pullTabArrow.textContent = state.drawerOpen ? '›' : '‹';
  }

  function toggleDrawer() {
    setDrawerOpen(!state.drawerOpen, state.drawerOpen);
  }

  // -----------------------------
  // Görsel Yükleme
  // -----------------------------
  function loadImageFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Lütfen geçerli bir görsel dosyası (PNG, JPG vb.) seçin.');
      return;
    }

    if (state.items.length > 0) {
      const ok = window.confirm('Yeni bir plan yüklendiğinde mevcut çizimler temizlenecektir. Devam edilsin mi?');
      if (!ok) return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        state.image = img;
        state.imageName = file.name || 'kat-plani';
        state.items = [];
        state.undoStack = [];
        state.redoStack = [];
        state.pendingFirstPoint = null;
        state.selectedItemId = null;
        state.hoveredItemId = null;
        state.listHoveredItemId = null;

        emptyState.classList.add('hidden');
        zoomControls.classList.remove('hidden');
        setTool('reference');
        fitImageToView();
        updateAll();
        showToast('Plan yüklendi! Mor kalemle 1. ve 2. noktaya tıklayarak referans duvarı çizin.');
      };
      img.onerror = () => {
        showToast('Görsel yüklenirken bir hata oluştu.');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // -----------------------------
  // Araç & Durum Yönetimi
  // -----------------------------
  function isDrawingTool(tool) {
    return (
      tool === 'reference' ||
      tool === 'wall' ||
      tool === 'column' ||
      tool === 'column_round' ||
      tool === 'beam' ||
      tool === 'slab' ||
      tool === 'door' ||
      tool === 'window'
    );
  }

  function setTool(tool) {
    state.tool = tool;
    state.pendingFirstPoint = null;
    toolButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
    updateCursor();
    updateStageBanner();
    render();
  }

  function updateCursor() {
    if (!state.image) {
      canvas.style.cursor = 'default';
      return;
    }
    if (state.isPanning) {
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (state.tool === 'pan' || state.spacePressed) {
      canvas.style.cursor = 'grab';
      return;
    }
    if (state.tool === 'eraser') {
      canvas.style.cursor = state.hoveredItemId ? 'pointer' : 'not-allowed';
      return;
    }
    if (state.tool === 'select') {
      canvas.style.cursor = state.hoveredItemId ? 'pointer' : 'default';
      return;
    }
    canvas.style.cursor = 'crosshair';
  }

  function updateStageBanner() {
    if (!state.image) {
      stageBanner.classList.add('hidden');
      return;
    }
    stageBanner.classList.remove('hidden');

    const refItem = getReferenceItem();
    const mpp = getMetersPerPixel();

    if (state.pendingFirstPoint) {
      const targetName = ITEM_STYLES[state.tool]?.label || 'Öğe';
      if (state.tool === 'slab' || state.tool === 'column') {
        stageBanner.textContent = `${targetName}: 2. çapraz köşeye tıklayın • İptal: Sağ tık veya ESC`;
      } else if (state.tool === 'column_round') {
        stageBanner.textContent = `${targetName}: Çapın karşı ucuna (2. nokta) tıklayın • İptal: Sağ tık veya ESC`;
      } else {
        const orthoInfo = state.orthoLock ? '90° kilit açık (Shift: serbest)' : 'Shift: 90° dik';
        stageBanner.textContent = `${targetName}: 2. noktaya tıklayın (${orthoInfo}) • İptal: Sağ tık veya ESC`;
      }
      return;
    }

    if (!refItem) {
      stageBanner.textContent = '1. Adım: Referans Duvar (Mor) ile uzunluğunu bildiğiniz bir duvarın 1. ve 2. noktasına tıklayın.';
    } else if (!mpp) {
      stageBanner.textContent = '2. Adım: Sağ paneldeki "Referans Gerçek Uzunluk" kutusuna ölçüyü girip Enter\'a basın.';
    } else if (state.tool === 'select') {
      stageBanner.textContent = 'Seç / Düzenle: Bir duvar, kolon, kiriş, döşeme veya boşluğa tıklayarak ölçülerini düzenleyin.';
    } else if (state.tool === 'eraser') {
      stageBanner.textContent = 'Silgi: Silmek istediğiniz öğenin üzerine tıklayın.';
    } else if (state.tool === 'pan') {
      stageBanner.textContent = 'Kaydır: Planı sürükleyin • Fare tekerleği ile yakınlaştırın.';
    } else {
      const info = ITEM_STYLES[state.tool];
      const startHint = (state.tool === 'slab' || state.tool === 'column')
        ? '1. köşeye tıklayın'
        : (state.tool === 'column_round' ? 'Çapın 1. kenarına tıklayın' : 'Başlangıç noktasına (1. nokta) tıklayın');
      stageBanner.textContent = `Aktif: ${info.label} — ${startHint} • Düzenlemek için Seç (S) veya Düzenle barını açın`;
    }
  }

  // -----------------------------
  // Köşe Yakalama (Snap) & 90° Dik Kilit
  // -----------------------------
  function getAllSnapPoints() {
    const pts = [];
    for (const it of state.items) {
      if (!it.points || it.points.length < 2) continue;
      if (it.kind === 'column' && it.shape === 'round') {
        const c = getCircleBounds(it.points);
        pts.push(
          { x: c.cx, y: c.cy },
          { x: c.cx - c.r, y: c.cy },
          { x: c.cx + c.r, y: c.cy },
          { x: c.cx, y: c.cy - c.r },
          { x: c.cx, y: c.cy + c.r }
        );
      } else if (it.kind === 'slab' || it.kind === 'column') {
        const r = getRectBounds(it.points);
        pts.push(
          { x: r.x, y: r.y },
          { x: r.x + r.w, y: r.y },
          { x: r.x, y: r.y + r.h },
          { x: r.x + r.w, y: r.y + r.h }
        );
      } else {
        pts.push(it.points[0], it.points[1]);
      }
    }
    return pts;
  }

  function findNearestSnapPoint(imgPt) {
    if (!state.snapCorners) return null;
    const threshold = 11 / state.view.scale;
    const candidates = getAllSnapPoints();
    let best = null;
    let bestD = threshold;
    for (const c of candidates) {
      const d = dist(imgPt, c);
      if (d <= bestD) {
        bestD = d;
        best = { x: c.x, y: c.y };
      }
    }
    return best;
  }

  function resolveSecondPoint(startPt, rawImgPt) {
    const snappedCorner = findNearestSnapPoint(rawImgPt);
    if (snappedCorner) {
      return { pt: snappedCorner, snapped: snappedCorner };
    }

    if (state.tool === 'slab' || state.tool === 'column' || state.tool === 'column_round') {
      return { pt: { x: rawImgPt.x, y: rawImgPt.y }, snapped: null };
    }

    const orthoActive = state.orthoLock !== state.shiftPressed;
    if (!orthoActive) {
      return { pt: { x: rawImgPt.x, y: rawImgPt.y }, snapped: null };
    }

    const dx = Math.abs(rawImgPt.x - startPt.x);
    const dy = Math.abs(rawImgPt.y - startPt.y);
    if (dx >= dy) {
      return { pt: { x: rawImgPt.x, y: startPt.y }, snapped: null };
    }
    return { pt: { x: startPt.x, y: rawImgPt.y }, snapped: null };
  }

  function findNearestWallForOpening(p1, p2) {
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const threshold = Math.max(24 / state.view.scale, 18);
    let bestWall = null;
    let bestD = threshold;

    for (const it of getAllCountedWalls()) {
      const d = pointToSegmentDistance(mid, it.points[0], it.points[1]);
      if (d <= bestD) {
        bestD = d;
        bestWall = it;
      }
    }
    return bestWall;
  }

  function findNearestWallForColumn2D(p1, p2, shape) {
    let cx, cy, reach;
    if (shape === 'round') {
      const c = getCircleBounds([p1, p2]);
      cx = c.cx;
      cy = c.cy;
      reach = c.r;
    } else {
      const r = getRectBounds([p1, p2]);
      cx = r.cx;
      cy = r.cy;
      reach = Math.max(r.w, r.h) / 2;
    }
    const center = { x: cx, y: cy };
    const threshold = reach + Math.max(14 / state.view.scale, 10);
    let bestWall = null;
    let bestD = threshold;

    for (const it of getAllCountedWalls()) {
      const d = pointToSegmentDistance(center, it.points[0], it.points[1]);
      if (d <= bestD) {
        bestD = d;
        bestWall = it;
      }
    }
    return bestWall;
  }

  function findItemAt(imgPoint) {
    const threshold = 12 / state.view.scale;
    // Önce çizgisel öğeleri (kapı, pencere, kolon, kiriş, duvar, referans) öncelikli kontrol et
    let closest = null;
    let minD = threshold;
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      if (it.kind === 'slab') continue;
      const d = pointToItemDistance(imgPoint, it);
      if (d <= minD) {
        minD = d;
        closest = it;
      }
    }
    if (closest) return closest;

    // Çizgi isabet etmezse döşeme alanlarını kontrol et
    const slabThresh = 8 / state.view.scale;
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      if (it.kind !== 'slab') continue;
      const d = pointToItemDistance(imgPoint, it);
      if (d <= slabThresh) {
        return it;
      }
    }
    return null;
  }

  // -----------------------------
  // Metraj, Kolon, Tuğla, Alçı ve Boya Hesaplamaları
  // -----------------------------
  function computeMetrics() {
    const mpp = getMetersPerPixel();
    const refItem = getReferenceItem();
    const refPx = refItem ? getLinePixelLength(refItem) : 0;

    const walls = getAllCountedWalls();
    const columns = state.items.filter((it) => it.kind === 'column');
    const beams = state.items.filter((it) => it.kind === 'beam');
    const slabs = state.items.filter((it) => it.kind === 'slab');
    const doors = state.items.filter((it) => it.kind === 'door');
    const windows = state.items.filter((it) => it.kind === 'window');

    const wallIdSet = new Set(walls.map((w) => w.id));

    // Her duvar için brüt değerleri hazırla
    const wallStats = new Map();
    let hasAnyMeasuredWall = false;

    for (const w of walls) {
      const lenM = getEffectiveLengthM(w, mpp);
      const heightM = getEffectiveHeightM(w);
      const thicknessM = Math.max(0, Number(w.thicknessCm) || 0) / 100;
      const brickType = getEffectiveBrickType(w);
      const surfaceType = SURFACE_MODES[w.surfaceType] ? w.surfaceType : 'int_ext';
      const grossAreaM2 = lenM !== null ? lenM * heightM : 0;

      if (lenM !== null) hasAnyMeasuredWall = true;

      wallStats.set(w.id, {
        wall: w,
        lenM: lenM ?? 0,
        measured: lenM !== null,
        heightM,
        thicknessM,
        surfaceType,
        brickType,
        grossAreaM2,
        linkedOpeningAreaM2: 0,
        deductedOpeningAreaM2: 0,
        linkedColumnAreaM2: 0,
        deductedColumnAreaM2: 0,
        netAreaM2: grossAreaM2,
        netVolM3: grossAreaM2 * thicknessM,
        brickCount: 0,
        plasterAreaM2: 0,
        plasterKg: 0,
        intPaintAreaM2: 0,
        intPaintLiters: 0,
        extPaintAreaM2: 0,
        extPaintLiters: 0,
      });
    }

    // Kapı ve pencere boşluklarını topla
    let doorTotalLenM = 0;
    let doorTotalAreaM2 = 0;
    let windowTotalLenM = 0;
    let windowTotalAreaM2 = 0;
    let unlinkedOpeningAreaM2 = 0;

    for (const op of [...doors, ...windows]) {
      const lenM = getEffectiveLengthM(op, mpp);
      const heightM = getEffectiveHeightM(op);
      const areaM2 = lenM !== null ? lenM * heightM : 0;

      if (op.kind === 'door') {
        doorTotalLenM += lenM ?? 0;
        doorTotalAreaM2 += areaM2;
      } else {
        windowTotalLenM += lenM ?? 0;
        windowTotalAreaM2 += areaM2;
      }

      if (state.deductOpenings && areaM2 > 0) {
        if (op.linkedWallId && wallIdSet.has(op.linkedWallId)) {
          wallStats.get(op.linkedWallId).linkedOpeningAreaM2 += areaM2;
        } else {
          unlinkedOpeningAreaM2 += areaM2;
        }
      }
    }

    // 1. Aşama: Doğrudan bağlı kapı/pencere boşluklarını duvarlardan düş
    let totalAreaAfterLinkedOp = 0;
    for (const ws of wallStats.values()) {
      const deductedLinked = Math.min(ws.grossAreaM2, ws.linkedOpeningAreaM2);
      ws.deductedOpeningAreaM2 = deductedLinked;
      ws.netAreaM2 = Math.max(0, ws.grossAreaM2 - deductedLinked);
      totalAreaAfterLinkedOp += ws.netAreaM2;
    }

    // 2. Aşama: Bağımsız kapı/pencere boşluklarını kalan duvarlara orantılı düş
    for (const ws of wallStats.values()) {
      if (state.deductOpenings && unlinkedOpeningAreaM2 > 0 && totalAreaAfterLinkedOp > 0) {
        const before = ws.netAreaM2;
        const ratio = Math.max(0, 1 - unlinkedOpeningAreaM2 / totalAreaAfterLinkedOp);
        ws.netAreaM2 = before * ratio;
        ws.deductedOpeningAreaM2 += (before - ws.netAreaM2);
      }
    }

    // 3. Aşama: 2B Kolonları (Dikdörtgen & Yuvarlak) topla — tuğla hesabından düşülür, beton/alçı/boya hesaplanır!
    const columnStats = new Map();
    let columnTotalLenM = 0;
    let columnTotalAreaSingleM2 = 0;
    let columnConcreteVolM3 = 0;
    let unlinkedColumnAreaM2 = 0;
    let hasAnyMeasuredCol = false;

    for (const col of columns) {
      const linkedWall = col.linkedWallId && wallIdSet.has(col.linkedWallId)
        ? wallStats.get(col.linkedWallId).wall
        : null;
      const cm = getColumnMetrics(col, mpp, linkedWall);

      hasAnyMeasuredCol = true;
      columnConcreteVolM3 += cm.concreteVolM3;
      columnTotalLenM += cm.wallSpanM;
      columnTotalAreaSingleM2 += cm.singleAreaM2;

      const stat = {
        col,
        shape: cm.shape,
        lenM: cm.wallSpanM,
        measured: cm.measured,
        heightM: cm.heightM,
        sectionWidthCm: cm.widthCm,
        sectionDepthCm: cm.depthCm,
        diameterCm: cm.diameterCm,
        concreteVolM3: cm.concreteVolM3,
        surfaceType: cm.surfaceType,
        deductMode: cm.deductMode,
        singleAreaM2: cm.singleAreaM2,
        plasterAreaM2: cm.plasterAreaM2,
        intPaintAreaM2: cm.intPaintAreaM2,
        extPaintAreaM2: cm.extPaintAreaM2,
        plasterKg: 0,
        intPaintLiters: 0,
        extPaintLiters: 0,
        deductedVolM3: 0,
        deductedBricks: 0,
        deductedBrickType: null,
      };
      columnStats.set(col.id, stat);

      if (cm.wallDeductAreaM2 > 0 && cm.deductMode !== 'none') {
        if (cm.deductMode === 'wall' && col.linkedWallId && wallIdSet.has(col.linkedWallId)) {
          const ws = wallStats.get(col.linkedWallId);
          ws.linkedColumnAreaM2 += cm.wallDeductAreaM2;
          stat.deductedVolM3 = cm.wallDeductAreaM2 * ws.thicknessM;
          stat.deductedBrickType = ws.brickType;
          stat.deductedBricks = Math.round(stat.deductedVolM3 / getBrickUnitVolume(ws.brickType));
        } else if (cm.deductMode === 'auto') {
          unlinkedColumnAreaM2 += cm.wallDeductAreaM2;
        }
      }
    }

    // 4. Aşama: Doğrudan bağlı kolonları duvar tuğla alanından düş (alçı & boyada çift sayım da önlenir)
    let totalAreaAfterLinkedCol = 0;
    for (const ws of wallStats.values()) {
      const deductedLinkedCol = Math.min(ws.netAreaM2, ws.linkedColumnAreaM2);
      ws.deductedColumnAreaM2 = deductedLinkedCol;
      ws.netAreaM2 = Math.max(0, ws.netAreaM2 - deductedLinkedCol);
      totalAreaAfterLinkedCol += ws.netAreaM2;
    }

    // 5. Aşama: Herhangi bir duvara bağlı olmayan kolonları kalan duvarların tuğla alanından orantılı düş
    let totalWeightedThickness = 0;
    for (const ws of wallStats.values()) {
      totalWeightedThickness += ws.netAreaM2 * ws.thicknessM;
    }
    const avgThicknessM = totalAreaAfterLinkedCol > 0 ? totalWeightedThickness / totalAreaAfterLinkedCol : 0;

    for (const ws of wallStats.values()) {
      if (unlinkedColumnAreaM2 > 0 && totalAreaAfterLinkedCol > 0) {
        const before = ws.netAreaM2;
        const ratio = Math.max(0, 1 - unlinkedColumnAreaM2 / totalAreaAfterLinkedCol);
        ws.netAreaM2 = before * ratio;
        ws.deductedColumnAreaM2 += (before - ws.netAreaM2);
      }
      ws.netVolM3 = ws.netAreaM2 * ws.thicknessM;
    }

    // Otomatik düşülen kolonların yaklaşık düşüm bilgisini doldur
    for (const stat of columnStats.values()) {
      if (stat.singleAreaM2 > 0 && stat.deductMode !== 'none' && !stat.deductedBrickType && avgThicknessM > 0) {
        stat.deductedVolM3 = stat.singleAreaM2 * avgThicknessM;
        const approxType = avgThicknessM * 100 < 20 ? '10' : '20';
        stat.deductedBrickType = approxType;
        stat.deductedBricks = Math.round(stat.deductedVolM3 / getBrickUnitVolume(approxType));
      }
    }

    // Duvar, yüzey (İç-İç / İç-Dış / Dış-Dış) ve tuğla toplamları
    const coats = Math.max(1, Math.round(state.paintCoats || 1));
    let totalWallLenM = 0;
    let totalGrossWallAreaM2 = 0;
    let totalDeductedOpeningAreaM2 = 0;
    let totalDeductedColumnAreaM2 = 0;
    let totalNetWallAreaSingleM2 = 0;
    let totalNetWallVolM3 = 0;

    const surfaceCounts = { int_int: 0, int_ext: 0, ext_ext: 0 };
    let interiorPaintAreaM2 = 0;
    let exteriorPaintAreaM2 = 0;
    let totalPlasterAreaM2 = 0;

    let brick10VolM3 = 0;
    let brick20VolM3 = 0;

    for (const ws of wallStats.values()) {
      totalWallLenM += ws.lenM;
      totalGrossWallAreaM2 += ws.grossAreaM2;
      totalDeductedOpeningAreaM2 += ws.deductedOpeningAreaM2;
      totalDeductedColumnAreaM2 += ws.deductedColumnAreaM2;
      totalNetWallAreaSingleM2 += ws.netAreaM2;
      totalNetWallVolM3 += ws.netVolM3;

      surfaceCounts[ws.surfaceType] = (surfaceCounts[ws.surfaceType] || 0) + 1;
      const mode = getSurfaceMode(ws.surfaceType);

      ws.intPaintAreaM2 = ws.netAreaM2 * mode.intFaces;
      ws.extPaintAreaM2 = ws.netAreaM2 * mode.extFaces;
      ws.plasterAreaM2 = ws.netAreaM2 * (mode.intFaces + mode.extFaces);
      ws.plasterKg = ws.plasterAreaM2 * PLASTER_KG_PER_M2;
      ws.intPaintLiters = ws.intPaintAreaM2 * PAINT_INT_L_PER_M2 * coats;
      ws.extPaintLiters = ws.extPaintAreaM2 * PAINT_EXT_L_PER_M2 * coats;
      ws.brickCount = ws.netVolM3 > 0 ? Math.ceil(ws.netVolM3 / getBrickUnitVolume(ws.brickType)) : 0;

      interiorPaintAreaM2 += ws.intPaintAreaM2;
      exteriorPaintAreaM2 += ws.extPaintAreaM2;
      totalPlasterAreaM2 += ws.plasterAreaM2;

      if (ws.brickType === '20') {
        brick20VolM3 += ws.netVolM3;
      } else {
        brick10VolM3 += ws.netVolM3;
      }
    }

    // Kolonların kendi sıva/alçı ve boya alanlarını ekle (tuğlaya ve duvar hacmine EKLENMEZ)
    for (const stat of columnStats.values()) {
      stat.plasterKg = stat.plasterAreaM2 * PLASTER_KG_PER_M2;
      stat.intPaintLiters = stat.intPaintAreaM2 * PAINT_INT_L_PER_M2 * coats;
      stat.extPaintLiters = stat.extPaintAreaM2 * PAINT_EXT_L_PER_M2 * coats;

      if (!stat.measured) continue;
      interiorPaintAreaM2 += stat.intPaintAreaM2;
      exteriorPaintAreaM2 += stat.extPaintAreaM2;
      totalPlasterAreaM2 += stat.plasterAreaM2;
    }

    // Kiriş beton hesabı (standart 30×60 cm, ayarlanabilir)
    const beamStats = new Map();
    let beamTotalLenM = 0;
    let beamConcreteVolM3 = 0;
    let hasAnyMeasuredBeam = false;

    for (const beam of beams) {
      const lenM = getEffectiveLengthM(beam, mpp);
      const sec = getBeamSectionCm(beam);
      const concreteVolM3 = lenM !== null ? lenM * (sec.widthCm / 100) * (sec.effectiveHeightCm / 100) : 0;

      if (lenM !== null) {
        hasAnyMeasuredBeam = true;
        beamTotalLenM += lenM;
        beamConcreteVolM3 += concreteVolM3;
      }

      beamStats.set(beam.id, {
        beam,
        lenM: lenM ?? 0,
        measured: lenM !== null,
        widthCm: sec.widthCm,
        heightCm: sec.heightCm,
        effectiveHeightCm: sec.effectiveHeightCm,
        concreteVolM3,
      });
    }

    // Döşeme beton hesabı (standart 12 cm kalınlık, ayarlanabilir)
    const slabStats = new Map();
    let slabTotalAreaM2 = 0;
    let slabConcreteVolM3 = 0;
    let hasAnyMeasuredSlab = false;

    for (const slab of slabs) {
      const sm = getSlabMetrics(slab, mpp);
      if (sm.measured) {
        hasAnyMeasuredSlab = true;
        slabTotalAreaM2 += sm.areaM2;
        slabConcreteVolM3 += sm.volM3;
      }
      slabStats.set(slab.id, {
        slab,
        ...sm,
        concreteVolM3: sm.volM3,
      });
    }

    const totalConcreteVolM3 = columnConcreteVolM3 + beamConcreteVolM3 + slabConcreteVolM3;

    // Tuğla adetleri (yalnızca kolonsuz ve boşluksuz net duvar hacminden!)
    const brick10Count = brick10VolM3 > 0 ? Math.ceil(brick10VolM3 / BRICK_10_VOL_M3) : 0;
    const brick20Count = brick20VolM3 > 0 ? Math.ceil(brick20VolM3 / BRICK_20_VOL_M3) : 0;

    // Alçı & Boya miktarları
    const plasterKg = totalPlasterAreaM2 * PLASTER_KG_PER_M2;
    const intPaintLiters = interiorPaintAreaM2 * PAINT_INT_L_PER_M2 * coats;
    const extPaintLiters = exteriorPaintAreaM2 * PAINT_EXT_L_PER_M2 * coats;
    const totalPaintLiters = intPaintLiters + extPaintLiters;

    const calibrated = Boolean(mpp);
    const hasData = calibrated || hasAnyMeasuredWall || hasAnyMeasuredCol || hasAnyMeasuredBeam || hasAnyMeasuredSlab;

    return {
      calibrated,
      hasData,
      mpp,
      pxPerMeter: mpp ? 1 / mpp : null,
      refPx,
      refLengthM: getReferenceMeters(),
      wallStats,
      columnStats,
      beamStats,
      slabStats,

      wallCount: walls.length,
      surfaceCounts,
      totalWallLenM,
      totalGrossWallAreaM2,
      totalDeductedOpeningAreaM2,
      totalDeductedColumnAreaM2,
      totalNetWallAreaSingleM2,
      totalNetWallVolM3,

      columnCount: columns.length,
      columnTotalLenM,
      columnTotalAreaSingleM2,
      columnConcreteVolM3,

      beamCount: beams.length,
      beamTotalLenM,
      beamConcreteVolM3,

      slabCount: slabs.length,
      slabTotalAreaM2,
      slabConcreteVolM3,

      totalConcreteVolM3,

      doorCount: doors.length,
      doorTotalLenM,
      doorTotalAreaM2,

      windowCount: windows.length,
      windowTotalLenM,
      windowTotalAreaM2,

      brick10VolM3,
      brick20VolM3,
      brick10Count,
      brick20Count,

      totalPlasterAreaM2,
      plasterKg,

      coats,
      interiorPaintAreaM2,
      exteriorPaintAreaM2,
      intPaintLiters,
      extPaintLiters,
      totalPaintLiters,
    };
  }

  // -----------------------------
  // Sağ Panel (Inspector) Güncelleme
  // -----------------------------
  function updateSummaryAndList(m) {
    const refItem = getReferenceItem();

    // 1. Referans Ölçek Kartı
    if (!refItem) {
      scaleStatusBadge.textContent = 'Referans Yok';
      scaleStatusBadge.className = 'status-pill status-warn';
      refLineInfo.innerHTML = '<strong>Referans Duvar (Mor)</strong> ile bir duvarın başlangıç ve bitiş noktasına tıklayın.';
      scaleMetaText.textContent = 'Ölçek henüz kalibre edilmedi.';
    } else if (!m.calibrated) {
      scaleStatusBadge.textContent = 'Uzunluk Girin';
      scaleStatusBadge.className = 'status-pill status-warn';
      refLineInfo.innerHTML = `Referans çizgi hazır (<strong>${Math.round(m.refPx)} px</strong>). Aşağıya gerçek uzunluğunu yazın.`;
      scaleMetaText.textContent = 'Hesaplama için pozitif bir referans uzunluk girin.';
    } else {
      scaleStatusBadge.textContent = 'Kalibre Edildi';
      scaleStatusBadge.className = 'status-pill status-ok';
      refLineInfo.innerHTML = `Referans duvar: <strong>${formatMeters(m.refLengthM)}</strong> (${Math.round(m.refPx)} px)`;
      scaleMetaText.textContent = `Ölçek: 1 metre = ${m.pxPerMeter.toFixed(1)} px  •  1 px = ${(m.mpp * 100).toFixed(2)} cm`;
    }

    // 3. Metraj & Malzeme Özeti
    columnCountVal.textContent = String(m.columnCount);
    beamCountVal.textContent = String(m.beamCount);
    slabCountVal.textContent = String(m.slabCount);
    doorCountVal.textContent = String(m.doorCount);
    windowCountVal.textContent = String(m.windowCount);
    paintCoatNote.textContent = `${m.coats} kat`;
    concreteStdNote.textContent = `${state.defaultColumnWidthCm}×${state.defaultColumnDepthCm} / Ø${state.defaultRoundColDiaCm} / ${state.defaultSlabThicknessCm} cm`;

    wallSurfaceBreakdownVal.textContent =
      `İç-İç: ${m.surfaceCounts.int_int} • İç-Dış: ${m.surfaceCounts.int_ext} • Dış-Dış: ${m.surfaceCounts.ext_ext}`;

    if (!m.hasData) {
      totalWallLengthVal.textContent = '—';
      wallSplitLenSub.textContent = `Toplam ${m.wallCount} duvar`;
      netWallVolumeVal.textContent = '—';
      netWallAreaSub.textContent = 'Net tek yüz: —';

      columnSummaryVal.textContent = '—';
      beamSummaryVal.textContent = '—';
      slabSummaryVal.textContent = '—';
      doorSummaryVal.textContent = '—';
      windowSummaryVal.textContent = '—';

      concreteColVal.textContent = '—';
      concreteBeamVal.textContent = '—';
      concreteSlabVal.textContent = '—';
      totalConcreteVal.textContent = '—';

      brick10Val.textContent = '—';
      brick20Val.textContent = '—';
      plasterAreaVal.textContent = '—';
      plasterKgVal.textContent = '—';
      intPaintVal.textContent = '—';
      extPaintVal.textContent = '—';
      totalPaintVal.textContent = '—';
    } else {
      totalWallLengthVal.textContent = formatMeters(m.totalWallLenM);
      wallSplitLenSub.textContent = `Toplam ${m.wallCount} duvar`;
      netWallVolumeVal.textContent = formatVolume(m.totalNetWallVolM3);
      netWallAreaSub.textContent = m.columnCount > 0
        ? `Duvar: ${formatArea(m.totalNetWallAreaSingleM2)} • Kolon: ${formatArea(m.columnTotalAreaSingleM2)}`
        : `Net tek yüz: ${formatArea(m.totalNetWallAreaSingleM2)}`;

      columnSummaryVal.textContent = m.columnCount > 0
        ? `${formatVolume(m.columnConcreteVolM3)} (${m.columnCount} adet)`
        : '0.00 m³';
      beamSummaryVal.textContent = m.beamCount > 0
        ? `${formatMeters(m.beamTotalLenM)} • ${formatVolume(m.beamConcreteVolM3)}`
        : '0.00 m';
      slabSummaryVal.textContent = m.slabCount > 0
        ? `${formatArea(m.slabTotalAreaM2)} • ${formatVolume(m.slabConcreteVolM3)}`
        : '0.00 m²';
      doorSummaryVal.textContent = m.doorCount > 0
        ? `${formatMeters(m.doorTotalLenM)} (${formatArea(m.doorTotalAreaM2)})`
        : '0.00 m';
      windowSummaryVal.textContent = m.windowCount > 0
        ? `${formatMeters(m.windowTotalLenM)} (${formatArea(m.windowTotalAreaM2)})`
        : '0.00 m';

      concreteColVal.textContent = m.columnCount > 0
        ? `${formatVolume(m.columnConcreteVolM3)} (${m.columnCount} adet)`
        : '0.00 m³';
      concreteBeamVal.textContent = m.beamCount > 0
        ? `${formatVolume(m.beamConcreteVolM3)} (${formatMeters(m.beamTotalLenM)})`
        : '0.00 m³';
      concreteSlabVal.textContent = m.slabCount > 0
        ? `${formatVolume(m.slabConcreteVolM3)} (${formatArea(m.slabTotalAreaM2)})`
        : '0.00 m³';
      totalConcreteVal.textContent = formatVolume(m.totalConcreteVolM3);

      brick10Val.textContent = m.brick10Count > 0
        ? `${formatInt(m.brick10Count)} adet (${formatVolume(m.brick10VolM3)})`
        : '0 adet';
      brick20Val.textContent = m.brick20Count > 0
        ? `${formatInt(m.brick20Count)} adet (${formatVolume(m.brick20VolM3)})`
        : '0 adet';

      plasterAreaVal.textContent = formatArea(m.totalPlasterAreaM2);
      const tonsText = m.plasterKg >= 1000 ? ` (${(m.plasterKg / 1000).toFixed(2)} ton)` : '';
      plasterKgVal.textContent = `${formatKg(m.plasterKg)}${tonsText}`;

      intPaintVal.textContent = `${formatLiters(m.intPaintLiters)} (${formatArea(m.interiorPaintAreaM2)})`;
      extPaintVal.textContent = `${formatLiters(m.extPaintLiters)} (${formatArea(m.exteriorPaintAreaM2)})`;
      totalPaintVal.textContent = formatLiters(m.totalPaintLiters);
    }

    renderItemList(m);
    updateHistoryButtons();
  }

  function updateInspector() {
    const m = computeMetrics();
    updateSummaryAndList(m);
    renderSelectedEditor(m);
  }

  // Düzenleyici inputlarına canlı (her tuşta) hacim/metraj güncelleme bağlayıcı
  function bindLiveInput(inputEl, applyFn, renderLiveNoteFn) {
    if (!inputEl) return;
    let pushed = false;

    inputEl.addEventListener('focus', () => {
      pushed = false;
    });

    inputEl.addEventListener('input', () => {
      const v = parseNum(inputEl.value);
      if (!Number.isFinite(v) || v <= 0) return;
      if (!pushed) {
        pushHistory();
        pushed = true;
      }
      applyFn(v);
      const m = computeMetrics();
      updateSummaryAndList(m);
      const liveBox = document.getElementById('edLiveCalc');
      if (liveBox && renderLiveNoteFn) {
        liveBox.innerHTML = renderLiveNoteFn(m);
      }
      render();
    });

    inputEl.addEventListener('change', () => {
      const v = parseNum(inputEl.value);
      if (Number.isFinite(v) && v > 0) {
        if (!pushed) {
          pushHistory();
          pushed = true;
        }
        applyFn(v);
      }
      pushed = false;
      updateAll();
    });
  }

  // -----------------------------
  // Seçili Öğe Düzenleme Kartı (Her Duvar / Kolon / Boşluk İçin)
  // -----------------------------
  function renderSelectedEditor(metrics) {
    const item = state.items.find((it) => it.id === state.selectedItemId);
    if (!item) {
      selectedEditorCard.classList.add('hidden');
      selectedEditorEmpty.classList.remove('hidden');
      editorBody.innerHTML = '';
      return;
    }

    selectedEditorEmpty.classList.add('hidden');
    selectedEditorCard.classList.remove('hidden');
    editorTitle.textContent = `${getItemDisplayName(item)}`;
    const mpp = metrics.mpp;

    if (item.kind === 'wall' || item.kind === 'reference') {
      const autoLenM = mpp ? getLinePixelLength(item) * mpp : null;
      const effLenM = getEffectiveLengthM(item, mpp);
      const effHeightM = getEffectiveHeightM(item);
      const effBrick = getEffectiveBrickType(item);
      const surfMode = getSurfaceMode(item.surfaceType);
      const isThinWall = item.thicknessCm < 20;
      const isCustomLen = item.kind !== 'reference' && Number.isFinite(item.customLengthM) && item.customLengthM > 0;

      const buildWallNote = (m) => {
        const ws = m.wallStats.get(item.id);
        if (!ws || !ws.measured) return 'Ölçü bekleniyor.';
        const b = getEffectiveBrickType(item);
        const sMode = getSurfaceMode(item.surfaceType);
        const brickCount = ws.netVolM3 > 0 ? Math.ceil(ws.netVolM3 / getBrickUnitVolume(b)) : 0;
        const wPlasterKg = ws.netAreaM2 * 2 * PLASTER_KG_PER_M2;
        const wIntPaintL = ws.netAreaM2 * sMode.intFaces * PAINT_INT_L_PER_M2 * m.coats;
        const wExtPaintL = ws.netAreaM2 * sMode.extFaces * PAINT_EXT_L_PER_M2 * m.coats;
        return `Net Alan: <strong>${formatArea(ws.netAreaM2)}</strong> • Hacim: <strong>${formatVolume(ws.netVolM3)}</strong> • Tuğla (${b}'lik): <strong>${formatInt(brickCount)} adet</strong><br/>Alçı: <strong>${formatKg(wPlasterKg)}</strong> • İç Boya: <strong>${formatLiters(wIntPaintL)}</strong> • Dış Boya: <strong>${formatLiters(wExtPaintL)}</strong>`;
      };

      editorBody.innerHTML = `
        <div class="param-grid">
          <div class="param-field param-field-full">
            <label>Duvar Yüzeyi (Boya Seçimi)</label>
            <div class="segmented segmented-3">
              <button type="button" class="seg-btn ${item.surfaceType === 'int_int' ? 'active' : ''}" data-ed-surface="int_int">İç - İç</button>
              <button type="button" class="seg-btn ${item.surfaceType === 'int_ext' ? 'active' : ''}" data-ed-surface="int_ext">İç - Dış</button>
              <button type="button" class="seg-btn ${item.surfaceType === 'ext_ext' ? 'active' : ''}" data-ed-surface="ext_ext">Dış - Dış</button>
            </div>
            <div class="editor-note editor-note-info" style="margin-top:4px">${surfMode.desc}</div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edLengthInput">Uzunluk</label>
              ${isCustomLen ? '<button type="button" class="mini-reset" id="edResetLenBtn">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edLengthInput" step="0.01" min="0.01"
                value="${effLenM !== null ? effLenM.toFixed(2) : ''}"
                placeholder="${autoLenM ? autoLenM.toFixed(2) : 'Ölçek yok'}"
                ${item.kind === 'reference' ? 'disabled' : ''} />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edHeightInput">Yükseklik</label>
              ${item.heightM ? '<button type="button" class="mini-reset" id="edResetHeightBtn">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edHeightInput" step="0.05" min="0.1" value="${effHeightM.toFixed(2)}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <label for="edThicknessInput">Kalınlık</label>
            <div class="input-suffix">
              <input type="number" id="edThicknessInput" step="1" min="5" value="${item.thicknessCm}" />
              <span>cm</span>
            </div>
            <div class="quick-chips">
              <button type="button" class="chip-btn ${item.thicknessCm === 10 ? 'active' : ''}" data-ed-thick="10">10</button>
              <button type="button" class="chip-btn ${item.thicknessCm === 15 ? 'active' : ''}" data-ed-thick="15">15</button>
              <button type="button" class="chip-btn ${item.thicknessCm === 20 ? 'active' : ''}" data-ed-thick="20">20</button>
            </div>
          </div>

          <div class="param-field">
            <label>Tuğla Tipi</label>
            <div class="segmented">
              <button type="button" class="seg-btn ${effBrick === '10' ? 'active' : ''}" data-ed-brick="10">10'luk</button>
              <button type="button" class="seg-btn ${effBrick === '20' ? 'active' : ''}" data-ed-brick="20"
                ${isThinWall ? 'disabled title="20 cm\'den ince duvara 20\'lik tuğla döşenemez!"' : ''}>20'lik</button>
            </div>
          </div>
        </div>

        ${isThinWall
          ? `<div class="editor-note editor-note-warn">Duvar kalınlığı ${item.thicknessCm} cm (&lt; 20 cm) olduğu için 20'lik tuğla kilitlidir — yalnızca 10'luk tuğla kullanılır.</div>`
          : ''}

        ${item.kind === 'reference' && !state.includeRefInWalls
          ? '<div class="editor-note editor-note-warn">Referans duvar şu an metraj hesabına dahil değil. Dahil etmek için yukarıdaki kutucuğu işaretleyin.</div>'
          : ''}

        <div class="editor-note editor-note-info" id="edLiveCalc">${buildWallNote(metrics)}</div>
      `;

      editorBody.querySelectorAll('[data-ed-surface]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const newSurface = btn.dataset.edSurface;
          if (item.surfaceType === newSurface) return;
          pushHistory();
          item.surfaceType = newSurface;
          updateAll();
        });
      });

      const applyThickness = (newThick, withHistory = true) => {
        if (!Number.isFinite(newThick) || newThick < 1) return;
        if (withHistory) pushHistory();
        const prevT = item.thicknessCm;
        item.thicknessCm = newThick;
        if (newThick < 20) {
          if (item.brickType === '20') {
            showToast('Duvar 20 cm altına indiği için 10\'luk tuğlaya geçirildi.');
          }
          item.brickType = '10';
        } else if (prevT < 20 && newThick >= 20) {
          item.brickType = '20';
        }
      };

      editorBody.querySelectorAll('[data-ed-thick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.edThick);
          if (item.thicknessCm !== val) {
            applyThickness(val, true);
            updateAll();
          }
        });
      });

      editorBody.querySelectorAll('[data-ed-brick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chosen = btn.dataset.edBrick;
          if (chosen === '20' && item.thicknessCm < 20) {
            showToast('20 cm\'den ince duvara 20\'lik tuğla döşenemez!');
            return;
          }
          if (item.brickType === chosen) return;
          pushHistory();
          item.brickType = chosen;
          updateAll();
        });
      });

      const edLengthInput = document.getElementById('edLengthInput');
      if (edLengthInput && item.kind !== 'reference') {
        bindLiveInput(edLengthInput, (v) => { item.customLengthM = v; }, buildWallNote);
      }

      const edResetLenBtn = document.getElementById('edResetLenBtn');
      if (edResetLenBtn) {
        edResetLenBtn.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      bindLiveInput(document.getElementById('edHeightInput'), (v) => { item.heightM = v; }, buildWallNote);

      const edResetHeightBtn = document.getElementById('edResetHeightBtn');
      if (edResetHeightBtn) {
        edResetHeightBtn.addEventListener('click', () => {
          pushHistory();
          item.heightM = null;
          updateAll();
        });
      }

      bindLiveInput(document.getElementById('edThicknessInput'), (v) => {
        applyThickness(v, false);
      }, buildWallNote);

      return;
    }

    // 2B Kolon Düzenleyici (Dikdörtgen & Yuvarlak)
    if (item.kind === 'column') {
      const shape = item.shape === 'round' ? 'round' : 'rect';
      const linkedWallObj = item.linkedWallId ? getAllCountedWalls().find((w) => w.id === item.linkedWallId) : null;
      const cm = getColumnMetrics(item, mpp, linkedWallObj);
      const surfMode = getSurfaceMode(item.surfaceType);
      const countedWalls = getAllCountedWalls();

      const deductMode = item.deductMode || (item.linkedWallId ? 'wall' : 'none');
      const curSelectVal = deductMode === 'none'
        ? 'none'
        : (deductMode === 'wall' && item.linkedWallId && countedWalls.some((w) => w.id === item.linkedWallId)
          ? `wall:${item.linkedWallId}`
          : 'auto');

      const wallOptionsHtml = countedWalls.map((w) => {
        const wLen = getEffectiveLengthM(w, mpp);
        const wName = getItemDisplayName(w);
        const selected = curSelectVal === `wall:${w.id}` ? 'selected' : '';
        return `<option value="wall:${w.id}" ${selected}>${wName} (${w.thicknessCm} cm${wLen ? `, ${wLen.toFixed(2)} m` : ''})</option>`;
      }).join('');

      const buildColNote = (m) => {
        const cs = m.columnStats.get(item.id);
        if (!cs) return '';
        const dimTitle = cs.shape === 'round'
          ? `Ø${Math.round(cs.diameterCm)} cm × ${cs.heightM.toFixed(2)} m`
          : `${Math.round(cs.sectionWidthCm)}×${Math.round(cs.sectionDepthCm)} cm × ${cs.heightM.toFixed(2)} m`;
        const deductLine = cs.deductedVolM3 > 0
          ? `<br/>Tuğladan düşülen: <strong>-${formatVolume(cs.deductedVolM3)} (-${formatInt(cs.deductedBricks)} adet ${cs.deductedBrickType}'lik tuğla)</strong>`
          : '';
        return `Beton Hacmi (${dimTitle}): <strong>${formatVolume(cs.concreteVolM3)}</strong><br/>Alçı Yüzeyi: <strong>${formatArea(cs.plasterAreaM2)}</strong> (${formatKg(cs.plasterKg)})<br/>İç Boya: <strong>${formatLiters(cs.intPaintLiters)}</strong> • Dış Boya: <strong>${formatLiters(cs.extPaintLiters)}</strong>${deductLine}`;
      };

      const resizeColVisual = () => {
        if (!mpp) return;
        const curM = getColumnMetrics(item, mpp, linkedWallObj);
        if (curM.shape === 'round') {
          const c = getCircleBounds(item.points);
          const halfPx = (curM.diameterCm / 100) / mpp / 2;
          item.points = [
            { x: c.cx - halfPx, y: c.cy },
            { x: c.cx + halfPx, y: c.cy },
          ];
        } else {
          const r = getRectBounds(item.points);
          const halfW = (curM.widthCm / 100) / mpp / 2;
          const halfH = (curM.depthCm / 100) / mpp / 2;
          item.points = [
            { x: r.cx - halfW, y: r.cy - halfH },
            { x: r.cx + halfW, y: r.cy + halfH },
          ];
        }
      };

      const dimInputsHtml = shape === 'round'
        ? `
          <div class="param-field">
            <div class="label-with-reset">
              <label for="edColDia">Çap (Ø)</label>
              <span>
                <button type="button" class="mini-reset" id="edColStdBtn">Ø${state.defaultRoundColDiaCm}</button>
                ${item.diameterCm ? ' <button type="button" class="mini-reset" id="edResetColDia">Oto</button>' : ''}
              </span>
            </div>
            <div class="input-suffix">
              <input type="number" id="edColDia" step="1" min="5" value="${Math.round(cm.diameterCm)}" />
              <span>cm</span>
            </div>
            <div class="quick-chips">
              <button type="button" class="chip-btn ${Math.round(cm.diameterCm) === 30 ? 'active' : ''}" data-ed-cdia="30">30</button>
              <button type="button" class="chip-btn ${Math.round(cm.diameterCm) === 40 ? 'active' : ''}" data-ed-cdia="40">40</button>
              <button type="button" class="chip-btn ${Math.round(cm.diameterCm) === 50 ? 'active' : ''}" data-ed-cdia="50">50</button>
              <button type="button" class="chip-btn ${Math.round(cm.diameterCm) === 60 ? 'active' : ''}" data-ed-cdia="60">60</button>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edColHeight">Yükseklik</label>
              ${item.heightM ? '<button type="button" class="mini-reset" id="edResetColHeight">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edColHeight" step="0.05" min="0.1" value="${cm.heightM.toFixed(2)}" />
              <span>m</span>
            </div>
          </div>
        `
        : `
          <div class="param-field">
            <div class="label-with-reset">
              <label for="edColSecW">En (X)</label>
              <span>
                <button type="button" class="mini-reset" id="edColStdBtn">${state.defaultColumnWidthCm}×${state.defaultColumnDepthCm}</button>
                ${item.sectionWidthCm ? ' <button type="button" class="mini-reset" id="edResetColSecW">Oto</button>' : ''}
              </span>
            </div>
            <div class="input-suffix">
              <input type="number" id="edColSecW" step="1" min="5" value="${Math.round(cm.widthCm)}" />
              <span>cm</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edColSecD">Boy (Y)</label>
              ${item.sectionDepthCm ? '<button type="button" class="mini-reset" id="edResetColSecD">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edColSecD" step="1" min="5" value="${Math.round(cm.depthCm)}" />
              <span>cm</span>
            </div>
          </div>

          <div class="param-field param-field-full">
            <div class="label-with-reset">
              <label for="edColHeight">Kolon Yüksekliği</label>
              ${item.heightM ? '<button type="button" class="mini-reset" id="edResetColHeight">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edColHeight" step="0.05" min="0.1" value="${cm.heightM.toFixed(2)}" />
              <span>m</span>
            </div>
          </div>
        `;

      editorBody.innerHTML = `
        <div class="param-grid">
          <div class="param-field param-field-full">
            <label>Kolon Şekli (2B)</label>
            <div class="segmented">
              <button type="button" class="seg-btn ${shape === 'rect' ? 'active' : ''}" data-ed-col-shape="rect">Dikdörtgen</button>
              <button type="button" class="seg-btn ${shape === 'round' ? 'active' : ''}" data-ed-col-shape="round">Yuvarlak (Ø)</button>
            </div>
          </div>

          ${dimInputsHtml}

          <div class="param-field param-field-full">
            <label>Kolon Yüzeyi (Boya Seçimi)</label>
            <div class="segmented segmented-3">
              <button type="button" class="seg-btn ${item.surfaceType === 'int_int' ? 'active' : ''}" data-ed-col-surface="int_int">İç - İç</button>
              <button type="button" class="seg-btn ${item.surfaceType === 'int_ext' ? 'active' : ''}" data-ed-col-surface="int_ext">İç - Dış</button>
              <button type="button" class="seg-btn ${item.surfaceType === 'ext_ext' ? 'active' : ''}" data-ed-col-surface="ext_ext">Dış - Dış</button>
            </div>
            <div class="editor-note editor-note-info" style="margin-top:4px">${surfMode.desc}</div>
          </div>

          <div class="param-field param-field-full">
            <label for="edColWallSelect">Tuğla &amp; Hacimden Düşüleceği Duvar</label>
            <select id="edColWallSelect" class="select-field">
              <option value="none" ${curSelectVal === 'none' ? 'selected' : ''}>Bağımsız (Duvardan Düşme)</option>
              <option value="auto" ${curSelectVal === 'auto' ? 'selected' : ''}>Otomatik (Duvarlardan Düş)</option>
              ${wallOptionsHtml}
            </select>
          </div>
        </div>

        <div class="editor-note editor-note-info" id="edLiveCalc">${buildColNote(metrics)}</div>
      `;

      editorBody.querySelectorAll('[data-ed-col-shape]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextShape = btn.dataset.edColShape;
          if (shape === nextShape) return;
          pushHistory();
          item.shape = nextShape;
          resizeColVisual();
          updateAll();
        });
      });

      editorBody.querySelectorAll('[data-ed-col-surface]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const newSurface = btn.dataset.edColSurface;
          if (item.surfaceType === newSurface) return;
          pushHistory();
          item.surfaceType = newSurface;
          updateAll();
        });
      });

      if (shape === 'round') {
        bindLiveInput(document.getElementById('edColDia'), (v) => {
          item.diameterCm = v;
          resizeColVisual();
        }, buildColNote);

        editorBody.querySelectorAll('[data-ed-cdia]').forEach((btn) => {
          btn.addEventListener('click', () => {
            pushHistory();
            item.diameterCm = Number(btn.dataset.edCdia);
            resizeColVisual();
            updateAll();
          });
        });

        const stdBtn = document.getElementById('edColStdBtn');
        if (stdBtn) {
          stdBtn.addEventListener('click', () => {
            pushHistory();
            item.diameterCm = Math.max(5, Number(state.defaultRoundColDiaCm) || 40);
            resizeColVisual();
            updateAll();
          });
        }

        const resetDia = document.getElementById('edResetColDia');
        if (resetDia) {
          resetDia.addEventListener('click', () => {
            pushHistory();
            item.diameterCm = null;
            updateAll();
          });
        }
      } else {
        bindLiveInput(document.getElementById('edColSecW'), (v) => {
          item.sectionWidthCm = v;
          resizeColVisual();
        }, buildColNote);

        bindLiveInput(document.getElementById('edColSecD'), (v) => {
          item.sectionDepthCm = v;
          resizeColVisual();
        }, buildColNote);

        const stdBtn = document.getElementById('edColStdBtn');
        if (stdBtn) {
          stdBtn.addEventListener('click', () => {
            pushHistory();
            item.sectionWidthCm = Math.max(5, Number(state.defaultColumnWidthCm) || 30);
            item.sectionDepthCm = Math.max(5, Number(state.defaultColumnDepthCm) || 60);
            resizeColVisual();
            updateAll();
          });
        }

        const resetColSecW = document.getElementById('edResetColSecW');
        if (resetColSecW) {
          resetColSecW.addEventListener('click', () => {
            pushHistory();
            item.sectionWidthCm = null;
            updateAll();
          });
        }

        const resetColSecD = document.getElementById('edResetColSecD');
        if (resetColSecD) {
          resetColSecD.addEventListener('click', () => {
            pushHistory();
            item.sectionDepthCm = null;
            updateAll();
          });
        }
      }

      bindLiveInput(document.getElementById('edColHeight'), (v) => {
        item.heightM = v;
      }, buildColNote);

      const resetColH = document.getElementById('edResetColHeight');
      if (resetColH) {
        resetColH.addEventListener('click', () => {
          pushHistory();
          item.heightM = null;
          updateAll();
        });
      }

      document.getElementById('edColWallSelect').addEventListener('change', (e) => {
        const val = e.target.value;
        pushHistory();
        if (val === 'none') {
          item.deductMode = 'none';
          item.linkedWallId = null;
        } else if (val === 'auto') {
          item.deductMode = 'auto';
          item.linkedWallId = null;
        } else if (val.startsWith('wall:')) {
          item.deductMode = 'wall';
          item.linkedWallId = Number(val.slice(5));
        }
        updateAll();
      });

      return;
    }

    // Kiriş Düzenleyici
    if (item.kind === 'beam') {
      const autoLenM = mpp ? getLinePixelLength(item) * mpp : null;
      const effLenM = getEffectiveLengthM(item, mpp);
      const sec = getBeamSectionCm(item);
      const isCustomLen = Number.isFinite(item.customLengthM) && item.customLengthM > 0;

      const buildBeamNote = (m) => {
        const bs = m.beamStats.get(item.id);
        if (!bs || !bs.measured) return 'Önce referans ölçeği belirleyin veya uzunluğu manuel girin.';
        const sarkma = state.deductSlabFromBeam ? ` (sarkma: ${bs.heightCm}-${state.defaultSlabThicknessCm} cm)` : '';
        return `Uzunluk: <strong>${formatMeters(bs.lenM)}</strong> • Kesit: <strong>${bs.widthCm}×${bs.effectiveHeightCm} cm</strong>${sarkma}<br/>Kiriş Betonu: <strong>${formatVolume(bs.concreteVolM3)}</strong>`;
      };

      const resizeBeamVisual = (newLenM) => {
        if (!mpp || !Number.isFinite(newLenM) || newLenM <= 0) return;
        const [p1, p2] = item.points;
        const curPx = dist(p1, p2);
        if (curPx <= 0) return;
        const targetPx = newLenM / mpp;
        const ux = (p2.x - p1.x) / curPx;
        const uy = (p2.y - p1.y) / curPx;
        item.points = [p1, { x: p1.x + ux * targetPx, y: p1.y + uy * targetPx }];
      };

      editorBody.innerHTML = `
        <div class="param-grid">
          <div class="param-field param-field-full">
            <div class="label-with-reset">
              <label for="edBeamLen">Kiriş Uzunluğu</label>
              ${isCustomLen ? '<button type="button" class="mini-reset" id="edResetBeamLen">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edBeamLen" step="0.01" min="0.01"
                value="${effLenM !== null ? effLenM.toFixed(2) : ''}"
                placeholder="${autoLenM ? autoLenM.toFixed(2) : 'Ölçek yok'}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edBeamW">Kiriş Eni</label>
              ${item.widthCm ? '<button type="button" class="mini-reset" id="edResetBeamW">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edBeamW" step="1" min="5" value="${sec.widthCm}" />
              <span>cm</span>
            </div>
            <div class="quick-chips">
              <button type="button" class="chip-btn ${sec.widthCm === 25 ? 'active' : ''}" data-ed-bw="25">25</button>
              <button type="button" class="chip-btn ${sec.widthCm === 30 ? 'active' : ''}" data-ed-bw="30">30</button>
              <button type="button" class="chip-btn ${sec.widthCm === 35 ? 'active' : ''}" data-ed-bw="35">35</button>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edBeamH">Kiriş Boyu (Yük.)</label>
              ${item.heightCm ? '<button type="button" class="mini-reset" id="edResetBeamH">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edBeamH" step="1" min="5" value="${sec.heightCm}" />
              <span>cm</span>
            </div>
            <div class="quick-chips">
              <button type="button" class="chip-btn ${sec.heightCm === 50 ? 'active' : ''}" data-ed-bh="50">50</button>
              <button type="button" class="chip-btn ${sec.heightCm === 60 ? 'active' : ''}" data-ed-bh="60">60</button>
              <button type="button" class="chip-btn ${sec.heightCm === 70 ? 'active' : ''}" data-ed-bh="70">70</button>
            </div>
          </div>
        </div>

        <div class="editor-note editor-note-info" id="edLiveCalc">${buildBeamNote(metrics)}</div>
      `;

      bindLiveInput(document.getElementById('edBeamLen'), (v) => {
        item.customLengthM = v;
        resizeBeamVisual(v);
      }, buildBeamNote);

      const resetBeamLen = document.getElementById('edResetBeamLen');
      if (resetBeamLen) {
        resetBeamLen.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      bindLiveInput(document.getElementById('edBeamW'), (v) => { item.widthCm = v; }, buildBeamNote);

      const resetBeamW = document.getElementById('edResetBeamW');
      if (resetBeamW) {
        resetBeamW.addEventListener('click', () => {
          pushHistory();
          item.widthCm = null;
          updateAll();
        });
      }

      editorBody.querySelectorAll('[data-ed-bw]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pushHistory();
          item.widthCm = Number(btn.dataset.edBw);
          updateAll();
        });
      });

      bindLiveInput(document.getElementById('edBeamH'), (v) => { item.heightCm = v; }, buildBeamNote);

      const resetBeamH = document.getElementById('edResetBeamH');
      if (resetBeamH) {
        resetBeamH.addEventListener('click', () => {
          pushHistory();
          item.heightCm = null;
          updateAll();
        });
      }

      editorBody.querySelectorAll('[data-ed-bh]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pushHistory();
          item.heightCm = Number(btn.dataset.edBh);
          updateAll();
        });
      });

      return;
    }

    // Döşeme Düzenleyici
    if (item.kind === 'slab') {
      const sm = getSlabMetrics(item, mpp);
      const hasCustomW = Number.isFinite(item.customWidthM) && item.customWidthM > 0;
      const hasCustomL = Number.isFinite(item.customLengthM) && item.customLengthM > 0;

      const buildSlabNote = (m) => {
        const ss = m.slabStats.get(item.id);
        if (!ss || !ss.measured) return 'Önce referans ölçeği belirleyin ya da En/Boy/Alan değerini manuel girin.';
        return `Alan: <strong>${formatArea(ss.areaM2)}</strong> × Kalınlık: <strong>${ss.thicknessCm} cm</strong> → Döşeme Betonu: <strong>${formatVolume(ss.concreteVolM3)}</strong>`;
      };

      const resizeSlabVisual = () => {
        if (!mpp) return;
        const curSm = getSlabMetrics(item, mpp);
        if (curSm.widthM && curSm.lengthM && !curSm.hasCustomArea) {
          const r = getRectBounds(item.points);
          const halfW = curSm.widthM / mpp / 2;
          const halfH = curSm.lengthM / mpp / 2;
          item.points = [
            { x: r.cx - halfW, y: r.cy - halfH },
            { x: r.cx + halfW, y: r.cy + halfH },
          ];
        }
      };

      editorBody.innerHTML = `
        <div class="param-grid">
          <div class="param-field">
            <div class="label-with-reset">
              <label for="edSlabW">En (X)</label>
              ${hasCustomW ? '<button type="button" class="mini-reset" id="edResetSlabW">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edSlabW" step="0.01" min="0.05"
                value="${sm.widthM !== null ? sm.widthM.toFixed(2) : ''}"
                placeholder="${sm.autoWidthM ? sm.autoWidthM.toFixed(2) : 'Ölçek yok'}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edSlabL">Boy (Y)</label>
              ${hasCustomL ? '<button type="button" class="mini-reset" id="edResetSlabL">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edSlabL" step="0.01" min="0.05"
                value="${sm.lengthM !== null ? sm.lengthM.toFixed(2) : ''}"
                placeholder="${sm.autoLengthM ? sm.autoLengthM.toFixed(2) : 'Ölçek yok'}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edSlabArea">Döşeme Alanı</label>
              ${sm.hasCustomArea ? '<button type="button" class="mini-reset" id="edResetSlabArea">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edSlabArea" step="0.01" min="0.01"
                value="${sm.areaM2 !== null ? sm.areaM2.toFixed(2) : ''}" placeholder="örn. 100" />
              <span>m²</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edSlabThick">Kalınlık</label>
              ${item.thicknessCm ? '<button type="button" class="mini-reset" id="edResetSlabThick">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edSlabThick" step="1" min="5" value="${sm.thicknessCm}" />
              <span>cm</span>
            </div>
            <div class="quick-chips">
              <button type="button" class="chip-btn ${sm.thicknessCm === 10 ? 'active' : ''}" data-ed-st="10">10</button>
              <button type="button" class="chip-btn ${sm.thicknessCm === 12 ? 'active' : ''}" data-ed-st="12">12</button>
              <button type="button" class="chip-btn ${sm.thicknessCm === 15 ? 'active' : ''}" data-ed-st="15">15</button>
            </div>
          </div>
        </div>

        <div class="editor-note editor-note-info" id="edLiveCalc">${buildSlabNote(metrics)}</div>
      `;

      const edSlabAreaEl = document.getElementById('edSlabArea');

      bindLiveInput(document.getElementById('edSlabW'), (v) => {
        item.customWidthM = v;
        item.customAreaM2 = null;
        resizeSlabVisual();
        const curSm = getSlabMetrics(item, mpp);
        if (edSlabAreaEl && curSm.areaM2 !== null) edSlabAreaEl.value = curSm.areaM2.toFixed(2);
      }, buildSlabNote);

      const resetSlabW = document.getElementById('edResetSlabW');
      if (resetSlabW) {
        resetSlabW.addEventListener('click', () => {
          pushHistory();
          item.customWidthM = null;
          updateAll();
        });
      }

      bindLiveInput(document.getElementById('edSlabL'), (v) => {
        item.customLengthM = v;
        item.customAreaM2 = null;
        resizeSlabVisual();
        const curSm = getSlabMetrics(item, mpp);
        if (edSlabAreaEl && curSm.areaM2 !== null) edSlabAreaEl.value = curSm.areaM2.toFixed(2);
      }, buildSlabNote);

      const resetSlabL = document.getElementById('edResetSlabL');
      if (resetSlabL) {
        resetSlabL.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      bindLiveInput(edSlabAreaEl, (v) => {
        item.customAreaM2 = v;
      }, buildSlabNote);

      const resetSlabArea = document.getElementById('edResetSlabArea');
      if (resetSlabArea) {
        resetSlabArea.addEventListener('click', () => {
          pushHistory();
          item.customAreaM2 = null;
          updateAll();
        });
      }

      bindLiveInput(document.getElementById('edSlabThick'), (v) => {
        item.thicknessCm = v;
      }, buildSlabNote);

      const resetSlabThick = document.getElementById('edResetSlabThick');
      if (resetSlabThick) {
        resetSlabThick.addEventListener('click', () => {
          pushHistory();
          item.thicknessCm = null;
          updateAll();
        });
      }

      editorBody.querySelectorAll('[data-ed-st]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pushHistory();
          item.thicknessCm = Number(btn.dataset.edSt);
          updateAll();
        });
      });

      return;
    }

    // Kapı / Pencere Düzenleyici
    if (item.kind === 'door' || item.kind === 'window') {
      const effLenM = getEffectiveLengthM(item, mpp);
      const effHeightM = getEffectiveHeightM(item);
      const isCustomLen = Number.isFinite(item.customLengthM) && item.customLengthM > 0;
      const countedWalls = getAllCountedWalls();

      const buildOpNote = (m) => {
        const l = getEffectiveLengthM(item, m.mpp);
        const h = getEffectiveHeightM(item);
        return l !== null ? `Boşluk Alanı: <strong>${formatArea(l * h)}</strong>` : 'Ölçek veya genişlik girin.';
      };

      const wallOptionsHtml = countedWalls.map((w) => {
        const wLen = getEffectiveLengthM(w, mpp);
        const wName = getItemDisplayName(w);
        const surf = getSurfaceMode(w.surfaceType).label;
        const selected = item.linkedWallId === w.id ? 'selected' : '';
        return `<option value="${w.id}" ${selected}>${wName} — ${surf}${wLen ? ` (${wLen.toFixed(2)} m)` : ''}</option>`;
      }).join('');

      const curSelectVal = item.linkedWallId && countedWalls.some((w) => w.id === item.linkedWallId)
        ? String(item.linkedWallId)
        : 'auto';

      editorBody.innerHTML = `
        <div class="param-grid">
          <div class="param-field">
            <div class="label-with-reset">
              <label for="edOpWidth">Genişlik</label>
              ${isCustomLen ? '<button type="button" class="mini-reset" id="edResetOpLen">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edOpWidth" step="0.01" min="0.05"
                value="${effLenM !== null ? effLenM.toFixed(2) : ''}" placeholder="Ölçek yok" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edOpHeight">Yükseklik</label>
              ${item.heightM ? '<button type="button" class="mini-reset" id="edResetOpHeight">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edOpHeight" step="0.05" min="0.1" value="${effHeightM.toFixed(2)}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field param-field-full">
            <label for="edOpWallSelect">Düşüleceği Duvar</label>
            <select id="edOpWallSelect" class="select-field">
              <option value="auto" ${curSelectVal === 'auto' ? 'selected' : ''}>Otomatik (Tüm Duvarlara Dağıt)</option>
              ${wallOptionsHtml}
            </select>
          </div>
        </div>

        <div class="editor-note editor-note-info" id="edLiveCalc">${buildOpNote(metrics)}</div>
      `;

      bindLiveInput(document.getElementById('edOpWidth'), (v) => { item.customLengthM = v; }, buildOpNote);

      const resetOpLen = document.getElementById('edResetOpLen');
      if (resetOpLen) {
        resetOpLen.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      bindLiveInput(document.getElementById('edOpHeight'), (v) => { item.heightM = v; }, buildOpNote);

      const resetOpH = document.getElementById('edResetOpHeight');
      if (resetOpH) {
        resetOpH.addEventListener('click', () => {
          pushHistory();
          item.heightM = null;
          updateAll();
        });
      }

      document.getElementById('edOpWallSelect').addEventListener('change', (e) => {
        const val = e.target.value;
        pushHistory();
        item.linkedWallId = val === 'auto' ? null : Number(val);
        updateAll();
      });
    }
  }

  // -----------------------------
  // Çizimler Listesi
  // -----------------------------
  function renderItemList(metrics) {
    const mpp = metrics.mpp;
    const countStr = String(state.items.length);
    strokeCountBadge.textContent = countStr;
    topbarCountBadge.textContent = countStr;
    pullTabCount.textContent = countStr;
    strokeListEl.innerHTML = '';

    if (state.items.length === 0) {
      const li = document.createElement('li');
      li.className = 'stroke-empty';
      li.textContent = 'Henüz çizim yapılmadı.';
      strokeListEl.appendChild(li);
      return;
    }

    state.items.forEach((item) => {
      const style = getItemStyle(item);
      const nameText = getItemDisplayName(item);
      let primaryVal = '';
      let subText = '';

      if (item.kind === 'slab') {
        const sm = getSlabMetrics(item, mpp);
        if (sm.measured) {
          primaryVal = formatArea(sm.areaM2);
          const dimStr = sm.widthM && sm.lengthM && !sm.hasCustomArea
            ? `${sm.widthM.toFixed(2)}×${sm.lengthM.toFixed(2)} m • `
            : '';
          subText = `${dimStr}${sm.thicknessCm} cm • ${formatVolume(sm.volM3)}`;
        } else {
          const r = getRectBounds(item.points);
          primaryVal = `${Math.round(r.w)}×${Math.round(r.h)} px`;
          subText = `${sm.thicknessCm} cm kalınlık`;
        }
      } else if (item.kind === 'column') {
        const linkedWall = item.linkedWallId ? getAllCountedWalls().find((w) => w.id === item.linkedWallId) : null;
        const cm = getColumnMetrics(item, mpp, linkedWall);
        const surfLabel = getSurfaceMode(item.surfaceType).label;
        if (cm.shape === 'round') {
          primaryVal = `Ø${Math.round(cm.diameterCm)} cm`;
          subText = `Yuvarlak • ${formatVolume(cm.concreteVolM3)} • ${surfLabel}`;
        } else {
          primaryVal = `${Math.round(cm.widthCm)}×${Math.round(cm.depthCm)} cm`;
          subText = `Dikdörtgen • ${formatVolume(cm.concreteVolM3)} • ${surfLabel}`;
        }
      } else {
        const lenM = getEffectiveLengthM(item, mpp);
        primaryVal = lenM !== null ? formatMeters(lenM) : `${Math.round(getLinePixelLength(item))} px`;

        if (item.kind === 'wall' || item.kind === 'reference') {
          const surfLabel = getSurfaceMode(item.surfaceType).label;
          const brick = getEffectiveBrickType(item);
          subText = `${surfLabel} • ${item.thicknessCm} cm • h:${getEffectiveHeightM(item).toFixed(2)}m • ${brick}'lik`;
        } else if (item.kind === 'beam') {
          const sec = getBeamSectionCm(item);
          const bVol = lenM !== null ? lenM * (sec.widthCm / 100) * (sec.effectiveHeightCm / 100) : null;
          subText = `${sec.widthCm}×${sec.effectiveHeightCm} cm${bVol !== null ? ` • ${formatVolume(bVol)}` : ''}`;
        } else {
          const h = getEffectiveHeightM(item);
          const linkedWall = item.linkedWallId
            ? getAllCountedWalls().find((x) => x.id === item.linkedWallId)
            : null;
          const linked = linkedWall ? getItemShortTag(linkedWall) : 'Genel';
          subText = `h: ${h.toFixed(2)} m • ${linked}`;
        }
      }

      const li = document.createElement('li');
      li.className = `stroke-item${item.id === state.selectedItemId ? ' selected' : ''}`;

      const left = document.createElement('div');
      left.className = 'stroke-item-left';

      const dot = document.createElement('i');
      dot.className = `dot ${style.dotClass}`;

      const info = document.createElement('div');
      info.className = 'stroke-item-info';

      const lbl = document.createElement('span');
      lbl.className = 'stroke-item-label';
      lbl.textContent = nameText;

      const sub = document.createElement('span');
      sub.className = 'stroke-item-sub';
      sub.textContent = subText;

      info.appendChild(lbl);
      info.appendChild(sub);
      left.appendChild(dot);
      left.appendChild(info);

      const right = document.createElement('div');
      right.className = 'stroke-item-right';

      const lenSpan = document.createElement('span');
      lenSpan.className = 'stroke-item-len';
      lenSpan.textContent = primaryVal;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'stroke-del-btn';
      delBtn.title = 'Sil';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteItemById(item.id);
      });

      right.appendChild(lenSpan);
      right.appendChild(delBtn);

      li.appendChild(left);
      li.appendChild(right);

      li.addEventListener('click', () => {
        state.selectedItemId = item.id;
        setDrawerOpen(true);
        updateInspector();
        render();
      });

      li.addEventListener('mouseenter', () => {
        state.listHoveredItemId = item.id;
        render();
      });
      li.addEventListener('mouseleave', () => {
        if (state.listHoveredItemId === item.id) {
          state.listHoveredItemId = null;
          render();
        }
      });

      strokeListEl.appendChild(li);
    });
  }

  function deleteItemById(id) {
    const idx = state.items.findIndex((it) => it.id === id);
    if (idx === -1) return;
    pushHistory();
    state.items.splice(idx, 1);

    state.items.forEach((it) => {
      if (it.linkedWallId === id) {
        it.linkedWallId = null;
        if (it.kind === 'column' && it.deductMode === 'wall') {
          it.deductMode = 'auto';
        }
      }
    });

    if (state.selectedItemId === id) state.selectedItemId = null;
    if (state.hoveredItemId === id) state.hoveredItemId = null;
    if (state.listHoveredItemId === id) state.listHoveredItemId = null;
    updateAll();
  }

  function updateAll() {
    updateHistoryButtons();
    updateInspector();
    updateStageBanner();
    updateCursor();
    render();
  }

  // -----------------------------
  // Canvas Çizimi (Render)
  // -----------------------------
  function roundRect(targetCtx, x, y, w, h, r) {
    targetCtx.beginPath();
    targetCtx.moveTo(x + r, y);
    targetCtx.arcTo(x + w, y, x + w, y + h, r);
    targetCtx.arcTo(x + w, y + h, x, y + h, r);
    targetCtx.arcTo(x, y + h, x, y, r);
    targetCtx.arcTo(x, y, x + w, y, r);
    targetCtx.closePath();
  }

  function drawPillLabel(targetCtx, x, y, text, bgColor, fontSize) {
    targetCtx.save();
    targetCtx.font = `700 ${fontSize}px "Segoe UI", sans-serif`;
    const metrics = targetCtx.measureText(text);
    const padX = fontSize * 0.5;
    const padY = fontSize * 0.28;
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + padY * 2;
    const bx = x - boxW / 2;
    const by = y - boxH / 2;

    targetCtx.fillStyle = bgColor;
    roundRect(targetCtx, bx, by, boxW, boxH, fontSize * 0.35);
    targetCtx.fill();

    targetCtx.fillStyle = '#ffffff';
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';
    targetCtx.fillText(text, x, y);
    targetCtx.restore();
  }

  function drawSlabOnContext(targetCtx, item, opts) {
    const { lineWidth, fontSize, isSelected, isHighlighted, tag, mpp, showLabel, previewOnly } = opts;
    const r = getRectBounds(item.points);
    if (r.w < 0.5 && r.h < 0.5) return;
    const style = ITEM_STYLES.slab;

    targetCtx.save();

    targetCtx.fillStyle = isSelected
      ? 'rgba(13, 148, 136, 0.24)'
      : (isHighlighted ? 'rgba(13, 148, 136, 0.20)' : 'rgba(13, 148, 136, 0.12)');
    targetCtx.fillRect(r.x, r.y, r.w, r.h);

    // İnce çapraz döşeme taraması
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(r.x, r.y, r.w, r.h);
    targetCtx.clip();
    targetCtx.strokeStyle = 'rgba(13, 148, 136, 0.20)';
    targetCtx.lineWidth = lineWidth * 0.35;
    const step = Math.max(lineWidth * 5, 16);
    for (let offset = -r.h; offset < r.w + r.h; offset += step) {
      targetCtx.beginPath();
      targetCtx.moveTo(r.x + offset, r.y);
      targetCtx.lineTo(r.x + offset - r.h, r.y + r.h);
      targetCtx.stroke();
    }
    targetCtx.restore();

    targetCtx.strokeStyle = isSelected ? '#2563eb' : style.color;
    targetCtx.lineWidth = isSelected ? lineWidth * 1.15 : lineWidth * 0.75;
    targetCtx.setLineDash([lineWidth * 2.2, lineWidth * 1.4]);
    targetCtx.strokeRect(r.x, r.y, r.w, r.h);
    targetCtx.setLineDash([]);

    if (showLabel) {
      let text = '';
      if (previewOnly) {
        if (mpp) {
          const wM = r.w * mpp;
          const hM = r.h * mpp;
          text = `DÖŞEME: ${wM.toFixed(2)}×${hM.toFixed(2)} m (${(wM * hM).toFixed(2)} m²)`;
        } else {
          text = `DÖŞEME: ${Math.round(r.w)}×${Math.round(r.h)} px`;
        }
      } else {
        const sm = getSlabMetrics(item, mpp);
        const areaText = sm.measured ? `${formatArea(sm.areaM2)} • ${sm.thicknessCm}cm` : `${Math.round(r.w)}×${Math.round(r.h)} px`;
        text = tag ? `${tag}: ${areaText}` : areaText;
      }
      drawPillLabel(targetCtx, r.cx, r.cy, text, style.color, fontSize);
    }

    targetCtx.restore();
  }

  function drawColumn2DOnContext(targetCtx, item, opts) {
    const { lineWidth, fontSize, isSelected, isHighlighted, tag, mpp, showLabel, previewOnly } = opts;
    const shape = item.shape === 'round' ? 'round' : 'rect';
    const style = ITEM_STYLES.column;

    targetCtx.save();

    if (shape === 'round') {
      const c = getCircleBounds(item.points);
      if (c.r < 0.5) {
        targetCtx.restore();
        return;
      }

      if (isSelected || isHighlighted) {
        targetCtx.beginPath();
        targetCtx.arc(c.cx, c.cy, c.r + lineWidth * 1.4, 0, Math.PI * 2);
        targetCtx.fillStyle = isSelected ? 'rgba(37, 99, 235, 0.24)' : 'rgba(15, 23, 42, 0.20)';
        targetCtx.fill();
      }

      targetCtx.beginPath();
      targetCtx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      targetCtx.fillStyle = 'rgba(51, 65, 85, 0.42)';
      targetCtx.fill();

      // Daire içi çapraz beton taraması
      targetCtx.save();
      targetCtx.beginPath();
      targetCtx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      targetCtx.clip();
      targetCtx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      targetCtx.lineWidth = lineWidth * 0.4;
      const step = Math.max(lineWidth * 2.1, 4);
      for (let offset = -c.d * 2; offset < c.d * 2; offset += step) {
        targetCtx.beginPath();
        targetCtx.moveTo(c.cx - c.r + offset, c.cy - c.r);
        targetCtx.lineTo(c.cx - c.r + offset - c.d, c.cy + c.r);
        targetCtx.stroke();
      }
      targetCtx.restore();

      targetCtx.beginPath();
      targetCtx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      targetCtx.strokeStyle = isSelected ? '#2563eb' : style.color;
      targetCtx.lineWidth = lineWidth * 0.95;
      if (previewOnly) targetCtx.setLineDash([lineWidth * 2, lineWidth * 1.2]);
      targetCtx.stroke();
      targetCtx.setLineDash([]);

      if (showLabel) {
        let text = '';
        if (previewOnly) {
          const dCm = mpp ? Math.round(c.d * mpp * 100) : null;
          text = dCm ? `YUVARLAK KOLON: Ø${dCm} cm` : `Ø${Math.round(c.d)} px`;
        } else {
          const cm = getColumnMetrics(item, mpp, null);
          const dimText = `Ø${Math.round(cm.diameterCm)} cm • ${formatVolume(cm.concreteVolM3)}`;
          text = tag ? `${tag}: ${dimText}` : dimText;
        }
        drawPillLabel(targetCtx, c.cx, c.cy - c.r - fontSize * 1.1, text, style.color, fontSize);
      }

      targetCtx.restore();
      return;
    }

    // 2D Dikdörtgen Kolon
    const r = getRectBounds(item.points);
    if (r.w < 0.5 && r.h < 0.5) {
      targetCtx.restore();
      return;
    }

    if (isSelected || isHighlighted) {
      const pad = lineWidth * 1.4;
      targetCtx.fillStyle = isSelected ? 'rgba(37, 99, 235, 0.24)' : 'rgba(15, 23, 42, 0.20)';
      targetCtx.fillRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
    }

    targetCtx.fillStyle = 'rgba(51, 65, 85, 0.42)';
    targetCtx.fillRect(r.x, r.y, r.w, r.h);

    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(r.x, r.y, r.w, r.h);
    targetCtx.clip();
    targetCtx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    targetCtx.lineWidth = lineWidth * 0.4;
    const step = Math.max(lineWidth * 2.1, 4);
    for (let offset = -r.h; offset < r.w + r.h; offset += step) {
      targetCtx.beginPath();
      targetCtx.moveTo(r.x + offset, r.y);
      targetCtx.lineTo(r.x + offset - r.h, r.y + r.h);
      targetCtx.stroke();
    }
    targetCtx.restore();

    targetCtx.strokeStyle = isSelected ? '#2563eb' : style.color;
    targetCtx.lineWidth = lineWidth * 0.95;
    if (previewOnly) targetCtx.setLineDash([lineWidth * 2, lineWidth * 1.2]);
    targetCtx.strokeRect(r.x, r.y, r.w, r.h);
    targetCtx.setLineDash([]);

    if (showLabel) {
      let text = '';
      if (previewOnly) {
        if (mpp) {
          text = `KOLON: ${Math.round(r.w * mpp * 100)}×${Math.round(r.h * mpp * 100)} cm`;
        } else {
          text = `KOLON: ${Math.round(r.w)}×${Math.round(r.h)} px`;
        }
      } else {
        const cm = getColumnMetrics(item, mpp, null);
        const dimText = `${Math.round(cm.widthCm)}×${Math.round(cm.depthCm)} cm • ${formatVolume(cm.concreteVolM3)}`;
        text = tag ? `${tag}: ${dimText}` : dimText;
      }
      drawPillLabel(targetCtx, r.cx, r.y - fontSize * 1.1, text, style.color, fontSize);
    }

    targetCtx.restore();
  }

  function drawLineItemOnContext(targetCtx, item, opts) {
    const { lineWidth, fontSize, isSelected, isHighlighted, tag, mpp, showLabel, previewOnly } = opts;
    const [p1, p2] = item.points;
    const style = getItemStyle(item);

    targetCtx.save();
    targetCtx.lineCap = item.kind === 'column' || item.kind === 'beam' ? 'butt' : 'round';
    targetCtx.lineJoin = 'round';

    if (isSelected || isHighlighted) {
      targetCtx.beginPath();
      targetCtx.moveTo(p1.x, p1.y);
      targetCtx.lineTo(p2.x, p2.y);
      targetCtx.strokeStyle = isSelected ? 'rgba(37, 99, 235, 0.45)' : 'rgba(15, 23, 42, 0.32)';
      targetCtx.lineWidth = lineWidth * 2.8;
      targetCtx.stroke();
    }

    targetCtx.beginPath();
    targetCtx.moveTo(p1.x, p1.y);
    targetCtx.lineTo(p2.x, p2.y);
    targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    targetCtx.lineWidth = lineWidth * (item.kind === 'column' ? 1.85 : 1.45);
    targetCtx.stroke();

    targetCtx.beginPath();
    targetCtx.moveTo(p1.x, p1.y);
    targetCtx.lineTo(p2.x, p2.y);
    targetCtx.strokeStyle = style.color;
    targetCtx.lineWidth = item.kind === 'column' ? lineWidth * 1.35 : (item.kind === 'beam' ? lineWidth * 1.15 : lineWidth);
    if (item.kind === 'reference' || previewOnly) {
      targetCtx.setLineDash([lineWidth * 2.5, lineWidth * 1.4]);
    } else if (item.kind === 'beam') {
      targetCtx.setLineDash([lineWidth * 3.2, lineWidth * 1.1, lineWidth * 0.9, lineWidth * 1.1]);
    }
    targetCtx.stroke();
    targetCtx.setLineDash([]);

    const r = lineWidth * 0.9;
    [p1, p2].forEach((p) => {
      targetCtx.beginPath();
      if (item.kind === 'column') {
        targetCtx.rect(p.x - r, p.y - r, r * 2, r * 2);
      } else {
        targetCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
      }
      targetCtx.fillStyle = '#ffffff';
      targetCtx.fill();
      targetCtx.lineWidth = lineWidth * 0.5;
      targetCtx.strokeStyle = isSelected ? '#2563eb' : style.color;
      targetCtx.stroke();
    });

    if (showLabel) {
      const lenM = previewOnly
        ? (mpp ? dist(p1, p2) * mpp : null)
        : getEffectiveLengthM(item, mpp);
      const lenStr = lenM !== null ? formatMeters(lenM) : `${Math.round(dist(p1, p2))} px`;
      let extra = '';
      if (!previewOnly && (item.kind === 'wall' || item.kind === 'reference')) {
        const surfShort = getSurfaceMode(item.surfaceType).label;
        extra = ` • ${item.thicknessCm}cm • ${surfShort}`;
      } else if (!previewOnly && item.kind === 'beam') {
        const sec = getBeamSectionCm(item);
        extra = ` • ${sec.widthCm}×${sec.effectiveHeightCm}cm`;
      }
      const text = tag ? `${tag}: ${lenStr}${extra}` : `${lenStr}${extra}`;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      drawPillLabel(targetCtx, midX, midY - fontSize * 1.15, text, style.color, fontSize);
    }

    targetCtx.restore();
  }

  function render() {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (!state.image) return;

    ctx.save();
    ctx.translate(state.view.offsetX, state.view.offsetY);
    ctx.scale(state.view.scale, state.view.scale);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, state.image.naturalWidth, state.image.naturalHeight);

    ctx.save();
    ctx.globalAlpha = state.imageOpacity;
    ctx.drawImage(state.image, 0, 0);
    ctx.restore();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 1 / state.view.scale;
    ctx.strokeRect(0, 0, state.image.naturalWidth, state.image.naturalHeight);

    const mpp = getMetersPerPixel();
    const invScale = 1 / state.view.scale;
    const lineWidth = state.penWidth * invScale;
    const fontSize = 11.5 * invScale;

    const orderRank = (it) => {
      if (it.kind === 'slab') return 0;
      if (it.kind === 'reference' || it.kind === 'wall') return 1;
      return 2;
    };
    const orderedItems = [...state.items].sort((a, b) => orderRank(a) - orderRank(b));

    for (const item of orderedItems) {
      const isSelected = item.id === state.selectedItemId;
      const isHighlighted = item.id === state.hoveredItemId || item.id === state.listHoveredItemId;
      const tag = getItemShortTag(item);
      const opts = {
        lineWidth,
        fontSize,
        isSelected,
        isHighlighted,
        tag,
        mpp,
        showLabel: state.showLabels || isSelected || isHighlighted,
        previewOnly: false,
      };
      if (item.kind === 'slab') {
        drawSlabOnContext(ctx, item, opts);
      } else if (item.kind === 'column') {
        drawColumn2DOnContext(ctx, item, opts);
      } else {
        drawLineItemOnContext(ctx, item, opts);
      }
    }

    // 2-nokta canlı önizleme
    if (state.pendingFirstPoint && state.cursorImgPoint && isDrawingTool(state.tool)) {
      const p1 = state.pendingFirstPoint;
      const resolved = resolveSecondPoint(p1, state.cursorImgPoint);
      const p2 = resolved.pt;

      if (state.tool === 'slab') {
        drawSlabOnContext(ctx, { kind: 'slab', points: [p1, p2] }, {
          lineWidth,
          fontSize,
          isSelected: false,
          isHighlighted: false,
          tag: '',
          mpp,
          showLabel: true,
          previewOnly: true,
        });
      } else if (state.tool === 'column' || state.tool === 'column_round') {
        drawColumn2DOnContext(ctx, {
          kind: 'column',
          shape: state.tool === 'column_round' ? 'round' : 'rect',
          points: [p1, p2],
        }, {
          lineWidth,
          fontSize,
          isSelected: false,
          isHighlighted: false,
          tag: '',
          mpp,
          showLabel: true,
          previewOnly: true,
        });
      } else {
        const previewLine = {
          kind: state.tool,
          points: [p1, p2],
        };
        drawLineItemOnContext(ctx, previewLine, {
          lineWidth,
          fontSize,
          isSelected: false,
          isHighlighted: false,
          tag: '',
          mpp,
          showLabel: true,
          previewOnly: true,
        });
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, lineWidth * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, lineWidth * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = '#2563eb';
      ctx.fill();
      ctx.restore();
    }

    // Köşe yakalama (Snap) halkası
    if (state.snapPoint && isDrawingTool(state.tool)) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(state.snapPoint.x, state.snapPoint.y, lineWidth * 2.1, 0, Math.PI * 2);
      ctx.strokeStyle = '#0ea5e9';
      ctx.lineWidth = lineWidth * 0.6;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // -----------------------------
  // PNG Dışa Aktar
  // -----------------------------
  function exportAnnotatedPng() {
    if (!state.image) return;
    const out = document.createElement('canvas');
    out.width = state.image.naturalWidth;
    out.height = state.image.naturalHeight;
    const octx = out.getContext('2d');

    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, out.width, out.height);
    octx.save();
    octx.globalAlpha = state.imageOpacity;
    octx.drawImage(state.image, 0, 0);
    octx.restore();

    const mpp = getMetersPerPixel();
    const baseUnit = Math.max(out.width, out.height) / 1000;
    const lineWidth = Math.max(2, state.penWidth * baseUnit * 0.9);
    const fontSize = Math.max(12, Math.round(12.5 * baseUnit));

    const orderRank = (it) => (it.kind === 'slab' ? 0 : (it.kind === 'reference' || it.kind === 'wall' ? 1 : 2));
    const orderedItems = [...state.items].sort((a, b) => orderRank(a) - orderRank(b));

    for (const item of orderedItems) {
      const opts = {
        lineWidth,
        fontSize,
        isSelected: false,
        isHighlighted: false,
        tag: getItemShortTag(item),
        mpp,
        showLabel: state.showLabels,
        previewOnly: false,
      };
      if (item.kind === 'slab') {
        drawSlabOnContext(octx, item, opts);
      } else if (item.kind === 'column') {
        drawColumn2DOnContext(octx, item, opts);
      } else {
        drawLineItemOnContext(octx, item, opts);
      }
    }

    const link = document.createElement('a');
    const cleanName = state.imageName.replace(/\.[^/.]+$/, '') || 'kat-plani';
    link.download = `${cleanName}-metraj.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    showToast('Çizimli kat planı PNG olarak indirildi.');
  }

  // -----------------------------
  // Detaylı CSV Raporu & Özeti Kopyala
  // -----------------------------
  function csvCell(val) {
    const str = String(val ?? '');
    if (/[;"\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function csvNum(n, digits = 2) {
    if (!Number.isFinite(n)) return '0';
    return n.toFixed(digits).replace('.', ',');
  }

  function csvRow(cells) {
    return cells.map(csvCell).join(';');
  }

  function buildDetailedCsv(m) {
    const nowStr = new Date().toLocaleString('tr-TR');
    const plasterBags35 = m.plasterKg > 0 ? Math.ceil(m.plasterKg / 35) : 0;
    const totalBricks = m.brick10Count + m.brick20Count;
    const countedWalls = getAllCountedWalls();
    const columns = state.items.filter((it) => it.kind === 'column');
    const beams = state.items.filter((it) => it.kind === 'beam');
    const slabs = state.items.filter((it) => it.kind === 'slab');
    const openings = state.items.filter((it) => it.kind === 'door' || it.kind === 'window');

    const rows = [];

    // BÖLÜM 1: GENEL METRAJ ÖZETİ
    rows.push(csvRow(['KAT PLANI DETAYLI METRAJ, BETONARME VE MALZEME RAPORU']));
    rows.push(csvRow(['Plan Dosyası', state.imageName || 'Belirtilmedi', 'Tarih', nowStr]));
    rows.push(csvRow(['Referans Duvar (m)', m.refLengthM ? csvNum(m.refLengthM, 2) : 'Manuel', 'Ölçek (px/m)', m.pxPerMeter ? csvNum(m.pxPerMeter, 2) : '-']));
    rows.push('');

    rows.push(csvRow(['1. GENEL METRAJ ÖZETİ', 'Değer', 'Birim', 'Açıklama']));
    rows.push(csvRow(['Toplam Duvar Sayısı', m.wallCount, 'adet', `İç-İç: ${m.surfaceCounts.int_int} | İç-Dış: ${m.surfaceCounts.int_ext} | Dış-Dış: ${m.surfaceCounts.ext_ext}`]));
    rows.push(csvRow(['Toplam Duvar Uzunluğu', csvNum(m.totalWallLenM, 2), 'm', 'Referans dahilse eklenir']));
    rows.push(csvRow(['Brüt Duvar Alanı (Tek Yüz)', csvNum(m.totalGrossWallAreaM2, 2), 'm²', 'Boşluk ve kolon düşümü öncesi']));
    rows.push(csvRow(['Düşülen Kapı & Pencere Alanı', csvNum(m.totalDeductedOpeningAreaM2, 2), 'm²', state.deductOpenings ? 'Düşüm açık' : 'Düşüm kapalı']));
    rows.push(csvRow(['Düşülen Kolon Alanı (Tuğladan)', csvNum(m.totalDeductedColumnAreaM2, 2), 'm²', 'Kolonlarda tuğla kullanılmaz']));
    rows.push(csvRow(['Net Duvar Alanı (Tek Yüz - Tuğlalı)', csvNum(m.totalNetWallAreaSingleM2, 2), 'm²', '']));
    rows.push(csvRow(['Net Duvar Hacmi (Tuğlalı)', csvNum(m.totalNetWallVolM3, 3), 'm³', 'Tuğla hesabına esas hacim']));
    rows.push(csvRow(['Kolon Sayısı', m.columnCount, 'adet', `Çizim uzunluğu: ${csvNum(m.columnTotalLenM, 2)} m | Beton: ${csvNum(m.columnConcreteVolM3, 3)} m³`]));
    rows.push(csvRow(['Kiriş Sayısı', m.beamCount, 'adet', `Toplam uzunluk: ${csvNum(m.beamTotalLenM, 2)} m | Beton: ${csvNum(m.beamConcreteVolM3, 3)} m³`]));
    rows.push(csvRow(['Döşeme Sayısı', m.slabCount, 'adet', `Toplam alan: ${csvNum(m.slabTotalAreaM2, 2)} m² | Beton: ${csvNum(m.slabConcreteVolM3, 3)} m³`]));
    rows.push(csvRow(['Toplam Beton Hacmi (Kolon+Kiriş+Döşeme)', csvNum(m.totalConcreteVolM3, 3), 'm³', `Kolon: ${csvNum(m.columnConcreteVolM3, 3)} + Kiriş: ${csvNum(m.beamConcreteVolM3, 3)} + Döşeme: ${csvNum(m.slabConcreteVolM3, 3)}`]));
    rows.push(csvRow(['Kapı Sayısı', m.doorCount, 'adet', `Toplam genişlik: ${csvNum(m.doorTotalLenM, 2)} m | Boşluk: ${csvNum(m.doorTotalAreaM2, 2)} m²`]));
    rows.push(csvRow(['Pencere Sayısı', m.windowCount, 'adet', `Toplam genişlik: ${csvNum(m.windowTotalLenM, 2)} m | Boşluk: ${csvNum(m.windowTotalAreaM2, 2)} m²`]));
    rows.push('');

    // BÖLÜM 2: MALZEME & BETON İHTİYAÇ ÖZETİ
    rows.push(csvRow(['2. BETON VE MALZEME İHTİYAÇ ÖZETİ', 'Miktar', 'Birim', 'Esas Alan / Hacim', 'Hesap Sabiti']));
    rows.push(csvRow(['Kolon Betonu', csvNum(m.columnConcreteVolM3, 3), 'm³', `${m.columnCount} adet kolon`, `Varsayılan ${state.defaultColumnWidthCm}×${state.defaultColumnDepthCm} cm`]));
    rows.push(csvRow(['Kiriş Betonu', csvNum(m.beamConcreteVolM3, 3), 'm³', `${m.beamCount} adet (${csvNum(m.beamTotalLenM, 2)} m)`, `Varsayılan ${state.defaultBeamWidthCm}×${state.defaultBeamHeightCm} cm${state.deductSlabFromBeam ? ' (sarkma)' : ''}`]));
    rows.push(csvRow(['Döşeme Betonu', csvNum(m.slabConcreteVolM3, 3), 'm³', `${m.slabCount} adet (${csvNum(m.slabTotalAreaM2, 2)} m²)`, `Varsayılan ${state.defaultSlabThicknessCm} cm kalınlık`]));
    rows.push(csvRow(['TOPLAM BETON HACMİ', csvNum(m.totalConcreteVolM3, 3), 'm³', 'Kolon + Kiriş + Döşeme', 'Toplam betonarme beton']));
    rows.push(csvRow(["10'luk Tuğla", m.brick10Count, 'adet', `${csvNum(m.brick10VolM3, 3)} m³`, '0,00361 m³/adet (<20 cm duvarlar)']));
    rows.push(csvRow(["20'lik Tuğla", m.brick20Count, 'adet', `${csvNum(m.brick20VolM3, 3)} m³`, '0,016 m³/adet (>=20 cm duvarlar)']));
    rows.push(csvRow(['Toplam Tuğla', totalBricks, 'adet', `${csvNum(m.totalNetWallVolM3, 3)} m³`, 'Kolonlar hariç']));
    rows.push(csvRow(['Alçı Miktarı (kg)', csvNum(m.plasterKg, 1), 'kg', `${csvNum(m.totalPlasterAreaM2, 2)} m² (2 yüz)`, '2,5 cm → 25 kg/m²']));
    rows.push(csvRow(['Alçı Miktarı (ton / 35 kg torba)', `${csvNum(m.plasterKg / 1000, 2)} ton`, `${plasterBags35} torba`, '35 kg standart torba', 'Duvar + Kolon 2 yüz']));
    rows.push(csvRow(['İç Cephe Boyası', csvNum(m.intPaintLiters, 2), 'L', `${csvNum(m.interiorPaintAreaM2, 2)} m²`, `0,10 L/m² × ${m.coats} kat`]));
    rows.push(csvRow(['Dış Cephe Boyası', csvNum(m.extPaintLiters, 2), 'L', `${csvNum(m.exteriorPaintAreaM2, 2)} m²`, `0,15 L/m² × ${m.coats} kat`]));
    rows.push(csvRow(['Toplam Boya', csvNum(m.totalPaintLiters, 2), 'L', `${csvNum(m.interiorPaintAreaM2 + m.exteriorPaintAreaM2, 2)} m²`, `${m.coats} kat`]));
    rows.push('');

    // BÖLÜM 3: DUVAR BAZLI DETAYLI CETVEL
    rows.push(csvRow(['3. DUVAR BAZLI DETAYLI METRAJ']));
    rows.push(csvRow([
      'Kod', 'Ad', 'Yüzey Tipi', 'Uzunluk (m)', 'Yükseklik (m)', 'Kalınlık (cm)',
      'Brüt Alan (m²)', 'Düşülen Boşluk (m²)', 'Düşülen Kolon (m²)', 'Net Alan Tek Yüz (m²)',
      'Net Hacim (m³)', 'Tuğla Tipi', 'Tuğla (adet)',
      'Alçı Yüzeyi 2 Yüz (m²)', 'Alçı (kg)',
      'İç Boya Alanı (m²)', 'İç Boya (L)', 'Dış Boya Alanı (m²)', 'Dış Boya (L)',
    ]));

    let wallPlasterAreaSum = 0;
    let wallPlasterKgSum = 0;
    let wallIntPaintAreaSum = 0;
    let wallIntPaintLSum = 0;
    let wallExtPaintAreaSum = 0;
    let wallExtPaintLSum = 0;

    for (const w of countedWalls) {
      const ws = m.wallStats.get(w.id);
      if (!ws) continue;
      wallPlasterAreaSum += ws.plasterAreaM2;
      wallPlasterKgSum += ws.plasterKg;
      wallIntPaintAreaSum += ws.intPaintAreaM2;
      wallIntPaintLSum += ws.intPaintLiters;
      wallExtPaintAreaSum += ws.extPaintAreaM2;
      wallExtPaintLSum += ws.extPaintLiters;

      rows.push(csvRow([
        getItemShortTag(w),
        getItemDisplayName(w),
        getSurfaceMode(ws.surfaceType).label,
        csvNum(ws.lenM, 2),
        csvNum(ws.heightM, 2),
        csvNum(w.thicknessCm, 0),
        csvNum(ws.grossAreaM2, 2),
        csvNum(ws.deductedOpeningAreaM2, 2),
        csvNum(ws.deductedColumnAreaM2, 2),
        csvNum(ws.netAreaM2, 2),
        csvNum(ws.netVolM3, 3),
        `${ws.brickType}'lik`,
        ws.brickCount,
        csvNum(ws.plasterAreaM2, 2),
        csvNum(ws.plasterKg, 1),
        csvNum(ws.intPaintAreaM2, 2),
        csvNum(ws.intPaintLiters, 2),
        csvNum(ws.extPaintAreaM2, 2),
        csvNum(ws.extPaintLiters, 2),
      ]));
    }

    rows.push(csvRow([
      'TOPLAM', `${m.wallCount} duvar`, '-',
      csvNum(m.totalWallLenM, 2), '-', '-',
      csvNum(m.totalGrossWallAreaM2, 2),
      csvNum(m.totalDeductedOpeningAreaM2, 2),
      csvNum(m.totalDeductedColumnAreaM2, 2),
      csvNum(m.totalNetWallAreaSingleM2, 2),
      csvNum(m.totalNetWallVolM3, 3),
      'Toplam Hacimden', totalBricks,
      csvNum(wallPlasterAreaSum, 2),
      csvNum(wallPlasterKgSum, 1),
      csvNum(wallIntPaintAreaSum, 2),
      csvNum(wallIntPaintLSum, 2),
      csvNum(wallExtPaintAreaSum, 2),
      csvNum(wallExtPaintLSum, 2),
    ]));
    rows.push('');

    // BÖLÜM 4: KOLON BAZLI DETAYLI CETVEL (Dikdörtgen & Yuvarlak Beton Hacmi + Alçı & Boya)
    rows.push(csvRow(['4. KOLON BAZLI DETAYLI METRAJ VE BETON HACMİ']));
    rows.push(csvRow([
      'Kod', 'Ad', 'Şekil', 'Yüzey Tipi', 'En (cm)', 'Boy (cm)', 'Çap Ø (cm)', 'Yükseklik (m)', 'Kolon Betonu (m³)',
      'Düşüldüğü Duvar', 'Tuğladan Düşülen Hacim (m³)', 'Düşülen Tuğla (adet)',
      'Alçı Yüzeyi (m²)', 'Alçı (kg)',
      'İç Boya Alanı (m²)', 'İç Boya (L)', 'Dış Boya Alanı (m²)', 'Dış Boya (L)',
    ]));

    let colPlasterAreaSum = 0;
    let colPlasterKgSum = 0;
    let colIntAreaSum = 0;
    let colIntLSum = 0;
    let colExtAreaSum = 0;
    let colExtLSum = 0;
    let colDeductVolSum = 0;
    let colDeductBrickSum = 0;

    for (const col of columns) {
      const cs = m.columnStats.get(col.id);
      if (!cs) continue;
      colPlasterAreaSum += cs.plasterAreaM2;
      colPlasterKgSum += cs.plasterKg;
      colIntAreaSum += cs.intPaintAreaM2;
      colIntLSum += cs.intPaintLiters;
      colExtAreaSum += cs.extPaintAreaM2;
      colExtLSum += cs.extPaintLiters;
      colDeductVolSum += cs.deductedVolM3;
      colDeductBrickSum += cs.deductedBricks;

      const linkedWall = col.linkedWallId
        ? countedWalls.find((x) => x.id === col.linkedWallId)
        : null;
      const linkLabel = cs.deductMode === 'none'
        ? 'Bağımsız'
        : (linkedWall ? getItemDisplayName(linkedWall) : 'Otomatik (Duvarlardan)');

      rows.push(csvRow([
        getItemShortTag(col),
        getItemDisplayName(col),
        cs.shape === 'round' ? 'Yuvarlak' : 'Dikdörtgen',
        getSurfaceMode(cs.surfaceType).label,
        cs.shape === 'round' ? '-' : csvNum(cs.sectionWidthCm, 0),
        cs.shape === 'round' ? '-' : csvNum(cs.sectionDepthCm, 0),
        cs.shape === 'round' ? csvNum(cs.diameterCm, 0) : '-',
        csvNum(cs.heightM, 2),
        csvNum(cs.concreteVolM3, 3),
        linkLabel,
        csvNum(cs.deductedVolM3, 3),
        cs.deductedBricks,
        csvNum(cs.plasterAreaM2, 2),
        csvNum(cs.plasterKg, 1),
        csvNum(cs.intPaintAreaM2, 2),
        csvNum(cs.intPaintLiters, 2),
        csvNum(cs.extPaintAreaM2, 2),
        csvNum(cs.extPaintLiters, 2),
      ]));
    }

    rows.push(csvRow([
      'TOPLAM', `${m.columnCount} kolon`, '-', '-', '-', '-', '-', '-',
      csvNum(m.columnConcreteVolM3, 3), '-',
      csvNum(colDeductVolSum, 3), colDeductBrickSum,
      csvNum(colPlasterAreaSum, 2), csvNum(colPlasterKgSum, 1),
      csvNum(colIntAreaSum, 2), csvNum(colIntLSum, 2),
      csvNum(colExtAreaSum, 2), csvNum(colExtLSum, 2),
    ]));
    rows.push('');

    // BÖLÜM 5: KİRİŞ BAZLI DETAYLI BETON CETVELİ
    rows.push(csvRow(['5. KİRİŞ BAZLI DETAYLI BETON METRAJI']));
    rows.push(csvRow(['Kod', 'Ad', 'Uzunluk (m)', 'En (cm)', 'Boy / Yükseklik (cm)', 'Efektif Yükseklik (cm)', 'Kiriş Betonu (m³)']));

    for (const beam of beams) {
      const bs = m.beamStats.get(beam.id);
      if (!bs) continue;
      rows.push(csvRow([
        getItemShortTag(beam),
        getItemDisplayName(beam),
        csvNum(bs.lenM, 2),
        csvNum(bs.widthCm, 0),
        csvNum(bs.heightCm, 0),
        csvNum(bs.effectiveHeightCm, 0),
        csvNum(bs.concreteVolM3, 3),
      ]));
    }

    rows.push(csvRow(['TOPLAM', `${m.beamCount} kiriş`, csvNum(m.beamTotalLenM, 2), '-', '-', '-', csvNum(m.beamConcreteVolM3, 3)]));
    rows.push('');

    // BÖLÜM 6: DÖŞEME BAZLI DETAYLI BETON CETVELİ
    rows.push(csvRow(['6. DÖŞEME BAZLI DETAYLI BETON METRAJI']));
    rows.push(csvRow(['Kod', 'Ad', 'En (m)', 'Boy (m)', 'Alan (m²)', 'Kalınlık (cm)', 'Döşeme Betonu (m³)']));

    for (const slab of slabs) {
      const ss = m.slabStats.get(slab.id);
      if (!ss) continue;
      rows.push(csvRow([
        getItemShortTag(slab),
        getItemDisplayName(slab),
        ss.widthM !== null ? csvNum(ss.widthM, 2) : '-',
        ss.lengthM !== null ? csvNum(ss.lengthM, 2) : '-',
        ss.areaM2 !== null ? csvNum(ss.areaM2, 2) : '0,00',
        csvNum(ss.thicknessCm, 0),
        csvNum(ss.concreteVolM3, 3),
      ]));
    }

    rows.push(csvRow(['TOPLAM', `${m.slabCount} döşeme`, '-', '-', csvNum(m.slabTotalAreaM2, 2), '-', csvNum(m.slabConcreteVolM3, 3)]));
    rows.push('');

    // BÖLÜM 7: KAPI VE PENCERE BOŞLUKLARI
    rows.push(csvRow(['7. KAPI VE PENCERE BOŞLUK LİSTESİ']));
    rows.push(csvRow(['Kod', 'Tür', 'Ad', 'Genişlik (m)', 'Yükseklik (m)', 'Boşluk Alanı (m²)', 'Bağlı Duvar']));

    for (const op of openings) {
      const lenM = getEffectiveLengthM(op, m.mpp) ?? 0;
      const hM = getEffectiveHeightM(op);
      const areaM2 = lenM * hM;
      const linkedWall = op.linkedWallId
        ? countedWalls.find((x) => x.id === op.linkedWallId)
        : null;
      rows.push(csvRow([
        getItemShortTag(op),
        op.kind === 'door' ? 'Kapı' : 'Pencere',
        getItemDisplayName(op),
        csvNum(lenM, 2),
        csvNum(hM, 2),
        csvNum(areaM2, 2),
        linkedWall ? getItemDisplayName(linkedWall) : 'Otomatik (Tüm Duvarlar)',
      ]));
    }

    rows.push(csvRow(['TOPLAM KAPI', `${m.doorCount} adet`, '-', csvNum(m.doorTotalLenM, 2), '-', csvNum(m.doorTotalAreaM2, 2), '-']));
    rows.push(csvRow(['TOPLAM PENCERE', `${m.windowCount} adet`, '-', csvNum(m.windowTotalLenM, 2), '-', csvNum(m.windowTotalAreaM2, 2), '-']));

    return rows.join('\r\n');
  }

  function exportDetailedCsv() {
    const m = computeMetrics();
    if (!m.hasData) {
      showToast('Önce referans duvarı çizip gerçek uzunluğunu girin.');
      return;
    }

    const csvContent = '\uFEFF' + buildDetailedCsv(m);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const cleanName = (state.imageName || 'kat-plani').replace(/\.[^/.]+$/, '');
    link.href = url;
    link.download = `${cleanName}-detayli-metraj.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Detaylı metraj raporu CSV (Excel uyumlu) olarak indirildi!');
  }

  function copySummaryText() {
    const m = computeMetrics();
    if (!m.hasData) {
      showToast('Önce referans duvarı çizip gerçek uzunluğunu girin.');
      return;
    }

    const csvText = buildDetailedCsv(m);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(csvText)
        .then(() => showToast('Detaylı CSV metraj raporu panoya kopyalandı! (Excel / metin yapıştırılabilir)'))
        .catch(() => fallbackCopy(csvText));
    } else {
      fallbackCopy(csvText);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('Detaylı CSV metraj raporu panoya kopyalandı!');
  }

  // -----------------------------
  // 2 Noktalı Canvas Tıklama & Fare Etkileşimleri
  // -----------------------------
  function createCompletedItem(p1, p2) {
    const id = state.nextId++;
    const defThick = Math.max(5, Number(state.defaultWallThicknessCm) || 20);
    const defBrick = defThick < 20 ? '10' : '20';

    if (state.tool === 'reference') {
      const refItem = {
        id,
        kind: 'reference',
        points: [p1, p2],
        surfaceType: state.defaultWallSurface,
        thicknessCm: defThick,
        brickType: defBrick,
        heightM: null,
        customLengthM: null,
      };
      pushHistory();
      state.items = state.items.filter((it) => it.kind !== 'reference');
      state.items.unshift(refItem);
      state.selectedItemId = refItem.id;
      if (!getReferenceMeters()) {
        refLengthInput.focus();
        showToast('Referans duvar çizildi! Sağ panelden gerçek uzunluğunu girin.');
      } else {
        showToast('Referans duvar güncellendi.');
      }
      return;
    }

    if (state.tool === 'wall') {
      const wallItem = {
        id,
        kind: 'wall',
        points: [p1, p2],
        surfaceType: state.defaultWallSurface,
        thicknessCm: defThick,
        brickType: defBrick,
        heightM: null,
        customLengthM: null,
      };
      pushHistory();
      state.items.push(wallItem);
      state.selectedItemId = wallItem.id;
    } else if (state.tool === 'column' || state.tool === 'column_round') {
      const shape = state.tool === 'column_round' ? 'round' : 'rect';
      const nearestWall = findNearestWallForColumn2D(p1, p2, shape);
      const colItem = {
        id,
        kind: 'column',
        shape,
        points: [p1, p2],
        surfaceType: nearestWall ? nearestWall.surfaceType : state.defaultWallSurface,
        linkedWallId: nearestWall ? nearestWall.id : null,
        deductMode: nearestWall ? 'wall' : 'none',
        heightM: null,
        sectionWidthCm: null,
        sectionDepthCm: null,
        diameterCm: null,
      };
      pushHistory();
      state.items.push(colItem);
      state.selectedItemId = colItem.id;
    } else if (state.tool === 'beam') {
      const beamItem = {
        id,
        kind: 'beam',
        points: [p1, p2],
        widthCm: null,
        heightCm: null,
        customLengthM: null,
      };
      pushHistory();
      state.items.push(beamItem);
      state.selectedItemId = beamItem.id;
    } else if (state.tool === 'slab') {
      const slabItem = {
        id,
        kind: 'slab',
        points: [p1, p2],
        thicknessCm: null,
        customWidthM: null,
        customLengthM: null,
        customAreaM2: null,
      };
      pushHistory();
      state.items.push(slabItem);
      state.selectedItemId = slabItem.id;
    } else if (state.tool === 'door' || state.tool === 'window') {
      const nearestWall = findNearestWallForOpening(p1, p2);
      const opItem = {
        id,
        kind: state.tool,
        points: [p1, p2],
        linkedWallId: nearestWall ? nearestWall.id : null,
        heightM: null,
        customLengthM: null,
      };
      pushHistory();
      state.items.push(opItem);
      state.selectedItemId = opItem.id;
    }

    if (!state.userDismissedDrawer) {
      setDrawerOpen(true);
    }
  }

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (state.pendingFirstPoint) {
      state.pendingFirstPoint = null;
      updateStageBanner();
      render();
      showToast('Nokta seçimi iptal edildi.');
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (!state.image) return;

    const isMiddleClick = e.button === 1;
    const shouldPan = isMiddleClick || state.tool === 'pan' || state.spacePressed;

    if (shouldPan) {
      canvas.setPointerCapture(e.pointerId);
      state.isPanning = true;
      state.panStartScreen = { x: e.clientX, y: e.clientY };
      state.panStartOffset = { x: state.view.offsetX, y: state.view.offsetY };
      updateCursor();
      return;
    }

    if (e.button !== 0) return;

    const pt = screenToImage(e.clientX, e.clientY);

    if (state.tool === 'eraser') {
      const hit = findItemAt(pt);
      if (hit) {
        deleteItemById(hit.id);
        showToast('Öğe silindi.');
      }
      return;
    }

    if (state.tool === 'select') {
      const hit = findItemAt(pt);
      state.selectedItemId = hit ? hit.id : null;
      if (hit) {
        setDrawerOpen(true);
      }
      updateInspector();
      render();
      return;
    }

    if (!isDrawingTool(state.tool)) return;

    // 1. Tıklama -> başlangıç noktası
    if (!state.pendingFirstPoint) {
      const snapped = findNearestSnapPoint(pt);
      state.pendingFirstPoint = snapped || { x: pt.x, y: pt.y };
      state.cursorImgPoint = { x: pt.x, y: pt.y };
      updateStageBanner();
      render();
      return;
    }

    // 2. Tıklama -> bitiş noktası
    const p1 = state.pendingFirstPoint;
    const resolved = resolveSecondPoint(p1, pt);
    const p2 = resolved.pt;

    const screenDist = dist(p1, p2) * state.view.scale;
    if (state.tool === 'slab' || state.tool === 'column') {
      const sw = Math.abs(p2.x - p1.x) * state.view.scale;
      const sh = Math.abs(p2.y - p1.y) * state.view.scale;
      if (sw < 5 || sh < 5) {
        showToast(`${state.tool === 'slab' ? 'Döşeme' : 'Dikdörtgen kolon'} için çapraz iki köşe seçin (en ve boy sıfır olamaz).`);
        return;
      }
    } else if (screenDist < 5) {
      showToast('İkinci nokta ilk noktaya çok yakın — farklı bir nokta seçin.');
      return;
    }

    state.pendingFirstPoint = null;
    createCompletedItem(p1, p2);
    updateAll();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!state.image) return;

    if (state.isPanning) {
      const dx = e.clientX - state.panStartScreen.x;
      const dy = e.clientY - state.panStartScreen.y;
      state.view.offsetX = state.panStartOffset.x + dx;
      state.view.offsetY = state.panStartOffset.y + dy;
      render();
      return;
    }

    const pt = screenToImage(e.clientX, e.clientY);
    state.cursorImgPoint = { x: pt.x, y: pt.y };

    if (isDrawingTool(state.tool)) {
      if (state.pendingFirstPoint) {
        const resolved = resolveSecondPoint(state.pendingFirstPoint, pt);
        state.snapPoint = resolved.snapped;
      } else {
        state.snapPoint = findNearestSnapPoint(pt);
      }
      render();
      return;
    }

    state.snapPoint = null;
    if (state.tool === 'eraser' || state.tool === 'select') {
      const hit = findItemAt(pt);
      const nextId = hit ? hit.id : null;
      if (nextId !== state.hoveredItemId) {
        state.hoveredItemId = nextId;
        updateCursor();
        render();
      }
    }
  });

  function stopPanning() {
    if (state.isPanning) {
      state.isPanning = false;
      updateCursor();
    }
  }

  canvas.addEventListener('pointerup', stopPanning);
  canvas.addEventListener('pointercancel', stopPanning);

  canvas.addEventListener('wheel', (e) => {
    if (!state.image) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomAt(factor, sx, sy);
  }, { passive: false });

  // -----------------------------
  // Sürükle-Bırak Görsel Yükleme
  // -----------------------------
  ['dragenter', 'dragover'].forEach((evt) => {
    canvasStage.addEventListener(evt, (e) => {
      e.preventDefault();
      canvasStage.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    canvasStage.addEventListener(evt, (e) => {
      e.preventDefault();
      canvasStage.classList.remove('drag-over');
    });
  });

  canvasStage.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImageFile(file);
  });

  // -----------------------------
  // UI Olay Dinleyicileri
  // -----------------------------
  uploadBtn.addEventListener('click', () => imageInput.click());
  emptyUploadBtn.addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadImageFile(file);
    imageInput.value = '';
  });

  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);

  clearBtn.addEventListener('click', () => {
    if (state.items.length === 0) return;
    if (!window.confirm('Tüm çizimleri silmek istediğinize emin misiniz?')) return;
    pushHistory();
    state.items = [];
    state.pendingFirstPoint = null;
    state.selectedItemId = null;
    updateAll();
    showToast('Tüm çizimler temizlendi.');
  });

  exportCsvBtn.addEventListener('click', exportDetailedCsv);
  cardExportCsvBtn.addEventListener('click', exportDetailedCsv);
  exportPngBtn.addEventListener('click', exportAnnotatedPng);
  copySummaryBtn.addEventListener('click', copySummaryText);

  toggleDrawerBtn.addEventListener('click', toggleDrawer);
  drawerPullTab.addEventListener('click', toggleDrawer);
  drawerCloseBtn.addEventListener('click', () => setDrawerOpen(false, true));

  editorCloseBtn.addEventListener('click', () => {
    state.selectedItemId = null;
    updateInspector();
    render();
  });

  editorDeleteBtn.addEventListener('click', () => {
    if (state.selectedItemId !== null) {
      deleteItemById(state.selectedItemId);
      showToast('Seçili öğe silindi.');
    }
  });

  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });

  orthoToggle.addEventListener('change', () => {
    state.orthoLock = orthoToggle.checked;
    updateStageBanner();
    render();
  });

  snapToggle.addEventListener('change', () => {
    state.snapCorners = snapToggle.checked;
    if (!state.snapCorners) state.snapPoint = null;
    render();
  });

  showLabelsToggle.addEventListener('change', () => {
    state.showLabels = showLabelsToggle.checked;
    render();
  });

  penWidthSlider.addEventListener('input', () => {
    state.penWidth = Number(penWidthSlider.value);
    penWidthValue.textContent = `${state.penWidth} px`;
    render();
  });

  opacitySlider.addEventListener('input', () => {
    const pct = Number(opacitySlider.value);
    state.imageOpacity = pct / 100;
    opacityValue.textContent = `${pct}%`;
    render();
  });

  zoomInBtn.addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    zoomAt(1.25, rect.width / 2, rect.height / 2);
  });

  zoomOutBtn.addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    zoomAt(1 / 1.25, rect.width / 2, rect.height / 2);
  });

  fitBtn.addEventListener('click', fitImageToView);

  // Referans & Parametre Girdileri
  refLengthInput.addEventListener('input', () => {
    const val = parseNum(refLengthInput.value);
    state.refLength = Number.isFinite(val) && val > 0 ? val : null;
    updateInspector();
    updateStageBanner();
    render();
  });

  refLengthInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && getMetersPerPixel()) {
      refLengthInput.blur();
      if (state.tool === 'reference') {
        setTool('wall');
        showToast('Ölçek kalibre edildi! Şimdi duvarları çizip üzerine tıklayarak İç-İç / İç-Dış / Dış-Dış seçebilirsiniz.');
      }
    }
  });

  refUnitSelect.addEventListener('change', () => {
    state.refUnit = refUnitSelect.value;
    updateInspector();
    render();
  });

  includeRefInWalls.addEventListener('change', () => {
    state.includeRefInWalls = includeRefInWalls.checked;
    updateInspector();
  });

  function bindNumericInput(inputEl, propName, fallback) {
    inputEl.addEventListener('input', () => {
      const val = parseNum(inputEl.value);
      state[propName] = Number.isFinite(val) && val >= 0 ? val : fallback;
      updateInspector();
      render();
    });
  }

  bindNumericInput(wallHeightInput, 'wallHeightM', 0);
  bindNumericInput(columnHeightInput, 'columnHeightM', 0);
  bindNumericInput(defaultWallThicknessInput, 'defaultWallThicknessCm', 20);
  bindNumericInput(doorHeightInput, 'doorHeightM', 0);
  bindNumericInput(windowHeightInput, 'windowHeightM', 0);
  bindNumericInput(paintCoatsInput, 'paintCoats', 1);
  bindNumericInput(defaultColWidthInput, 'defaultColumnWidthCm', 30);
  bindNumericInput(defaultColDepthInput, 'defaultColumnDepthCm', 60);
  bindNumericInput(defaultRoundColDiaInput, 'defaultRoundColDiaCm', 40);
  bindNumericInput(defaultBeamWidthInput, 'defaultBeamWidthCm', 30);
  bindNumericInput(defaultBeamHeightInput, 'defaultBeamHeightCm', 60);
  bindNumericInput(defaultSlabThicknessInput, 'defaultSlabThicknessCm', 12);

  defaultWallSurfaceSelect.addEventListener('change', () => {
    state.defaultWallSurface = defaultWallSurfaceSelect.value;
  });

  deductOpeningsToggle.addEventListener('change', () => {
    state.deductOpenings = deductOpeningsToggle.checked;
    updateInspector();
  });

  deductSlabFromBeamToggle.addEventListener('change', () => {
    state.deductSlabFromBeam = deductSlabFromBeamToggle.checked;
    updateInspector();
    render();
  });

  // -----------------------------
  // Klavye Kısayolları
  // -----------------------------
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift') {
      state.shiftPressed = true;
      if (state.pendingFirstPoint) render();
    }

    if (e.key === 'Escape' && state.pendingFirstPoint) {
      state.pendingFirstPoint = null;
      updateStageBanner();
      render();
      return;
    }

    const activeTag = document.activeElement?.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      if (!isTyping) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      if (!isTyping) {
        e.preventDefault();
        redo();
      }
      return;
    }

    if (isTyping) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (state.selectedItemId !== null) {
        e.preventDefault();
        deleteItemById(state.selectedItemId);
        showToast('Seçili öğe silindi.');
      }
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (!state.spacePressed) {
        state.spacePressed = true;
        updateCursor();
      }
      return;
    }

    switch (e.key.toLowerCase()) {
      case 'r': setTool('reference'); break;
      case 'd':
      case 'w': setTool('wall'); break;
      case 'c': setTool('column'); break;
      case 'o': setTool('column_round'); break;
      case 'b': setTool('beam'); break;
      case 'f': setTool('slab'); break;
      case 'k': setTool('door'); break;
      case 'p': setTool('window'); break;
      case 's': setTool('select'); break;
      case 'e': setTool('eraser'); break;
      case 'h': setTool('pan'); break;
      default: break;
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') {
      state.shiftPressed = false;
      if (state.pendingFirstPoint) render();
    }
    if (e.code === 'Space') {
      state.spacePressed = false;
      updateCursor();
    }
  });

  window.addEventListener('resize', resizeCanvas);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resizeCanvas).observe(canvasStage);
  }

  // İlk başlatma
  resizeCanvas();
  updateAll();
})();
