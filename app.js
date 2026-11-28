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
    reference: { label: 'Referans Duvar', short: 'REF', color: '#9333ea', dotClass: 'dot-reference' },
    wall:      { label: 'Duvar',          short: 'D',   color: '#dc2626', dotClass: 'dot-wall' },
    column:    { label: 'Kolon',          short: 'KL',  color: '#334155', dotClass: 'dot-column' },
    door:      { label: 'Kapı',           short: 'K',   color: '#16a34a', dotClass: 'dot-door' },
    window:    { label: 'Pencere',        short: 'P',   color: '#0284c7', dotClass: 'dot-window' },
  };

  // -----------------------------
  // Uygulama Durumu
  // -----------------------------
  const state = {
    image: null,
    imageName: '',
    // 'reference' | 'wall' | 'column' | 'door' | 'window' | 'select' | 'eraser' | 'pan'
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
      - Kolon (2 noktalı çizgi — tuğla/duvar hacmi hariç, alçı & boya alanına dahil):
        { id, kind: 'column', points: [p1, p2], surfaceType: 'int_int'|'int_ext'|'ext_ext',
          heightM: null|number, customLengthM: null|number }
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

  const copySummaryBtn = document.getElementById('copySummaryBtn');
  const totalWallLengthVal = document.getElementById('totalWallLengthVal');
  const wallSplitLenSub = document.getElementById('wallSplitLenSub');
  const netWallVolumeVal = document.getElementById('netWallVolumeVal');
  const netWallAreaSub = document.getElementById('netWallAreaSub');

  const wallSurfaceBreakdownVal = document.getElementById('wallSurfaceBreakdownVal');
  const columnCountVal = document.getElementById('columnCountVal');
  const columnSummaryVal = document.getElementById('columnSummaryVal');
  const doorCountVal = document.getElementById('doorCountVal');
  const doorSummaryVal = document.getElementById('doorSummaryVal');
  const windowCountVal = document.getElementById('windowCountVal');
  const windowSummaryVal = document.getElementById('windowSummaryVal');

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

  function dist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function getItemStyle(item) {
    return ITEM_STYLES[item.kind] || ITEM_STYLES.wall;
  }

  function getSurfaceMode(surfaceType) {
    return SURFACE_MODES[surfaceType] || SURFACE_MODES.int_ext;
  }

  function getLinePixelLength(item) {
    if (!item.points || item.points.length < 2) return 0;
    return dist(item.points[0], item.points[1]);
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
    return pointToSegmentDistance(p, item.points[0], item.points[1]);
  }

  function formatMeters(m) {
    return `${m.toFixed(2)} m`;
  }

  function formatArea(m2) {
    return `${m2.toFixed(2)} m²`;
  }

  function formatVolume(m3) {
    if (m3 > 0 && m3 < 0.1) return `${m3.toFixed(3)} m³`;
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

  function isWallCounted(item) {
    return item.kind === 'wall' || (item.kind === 'reference' && state.includeRefInWalls);
  }

  function getAllCountedWalls() {
    return state.items.filter(isWallCounted);
  }

  function getItemDisplayName(item) {
    const counters = { reference: 0, wall: 0, column: 0, door: 0, window: 0 };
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
    const counters = { reference: 0, wall: 0, column: 0, door: 0, window: 0 };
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
      const orthoInfo = state.orthoLock ? '90° kilit açık (Shift: serbest)' : 'Shift: 90° dik';
      stageBanner.textContent = `${targetName}: 2. noktaya tıklayın (${orthoInfo}) • İptal: Sağ tık veya ESC`;
      return;
    }

    if (!refItem) {
      stageBanner.textContent = '1. Adım: Referans Duvar (Mor) ile uzunluğunu bildiğiniz bir duvarın 1. ve 2. noktasına tıklayın.';
    } else if (!mpp) {
      stageBanner.textContent = '2. Adım: Sağ paneldeki "Referans Gerçek Uzunluk" kutusuna ölçüyü girip Enter\'a basın.';
    } else if (state.tool === 'select') {
      stageBanner.textContent = 'Seç / Düzenle: Bir duvar veya kolona tıklayarak İç-İç / İç-Dış / Dış-Dış yüzey tipini ve ölçülerini ayarlayın.';
    } else if (state.tool === 'eraser') {
      stageBanner.textContent = 'Silgi: Silmek istediğiniz öğenin üzerine tıklayın.';
    } else if (state.tool === 'pan') {
      stageBanner.textContent = 'Kaydır: Planı sürükleyin • Fare tekerleği ile yakınlaştırın.';
    } else {
      const info = ITEM_STYLES[state.tool];
      stageBanner.textContent = `Aktif: ${info.label} — Başlangıç noktasına (1. nokta) tıklayın • Düzenlemek için Seç (S) veya Düzenle barını açın`;
    }
  }

  // -----------------------------
  // Köşe Yakalama (Snap) & 90° Dik Kilit
  // -----------------------------
  function getAllSnapPoints() {
    const pts = [];
    for (const it of state.items) {
      if (it.points && it.points.length >= 2) {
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

  function findItemAt(imgPoint) {
    const threshold = 12 / state.view.scale;
    let closest = null;
    let minD = threshold;
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      const d = pointToItemDistance(imgPoint, it);
      if (d <= minD) {
        minD = d;
        closest = it;
      }
    }
    return closest;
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

    // 3. Aşama: Kolonları topla — kolonlarda tuğla kullanılmaz, bağlı olduğu duvarın tuğla/hacim hesabından düşülür!
    const columnStats = new Map();
    let columnTotalLenM = 0;
    let columnTotalAreaSingleM2 = 0;
    let unlinkedColumnAreaM2 = 0;
    let hasAnyMeasuredCol = false;

    for (const col of columns) {
      const lenM = getEffectiveLengthM(col, mpp);
      const h = getEffectiveHeightM(col);
      const surfaceType = SURFACE_MODES[col.surfaceType] ? col.surfaceType : 'int_ext';
      const deductMode = col.deductMode || (col.linkedWallId ? 'wall' : 'auto');
      const singleAreaM2 = lenM !== null ? lenM * h : 0;

      if (lenM !== null) {
        hasAnyMeasuredCol = true;
        columnTotalLenM += lenM;
        columnTotalAreaSingleM2 += singleAreaM2;
      }

      const stat = {
        col,
        lenM: lenM ?? 0,
        measured: lenM !== null,
        heightM: h,
        surfaceType,
        deductMode,
        singleAreaM2,
        deductedVolM3: 0,
        deductedBricks: 0,
        deductedBrickType: null,
      };
      columnStats.set(col.id, stat);

      if (singleAreaM2 > 0 && deductMode !== 'none') {
        if (deductMode === 'wall' && col.linkedWallId && wallIdSet.has(col.linkedWallId)) {
          const ws = wallStats.get(col.linkedWallId);
          ws.linkedColumnAreaM2 += singleAreaM2;
          stat.deductedVolM3 = singleAreaM2 * ws.thicknessM;
          stat.deductedBrickType = ws.brickType;
          stat.deductedBricks = Math.round(stat.deductedVolM3 / getBrickUnitVolume(ws.brickType));
        } else {
          unlinkedColumnAreaM2 += singleAreaM2;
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
      const mode = getSurfaceMode(stat.surfaceType);
      stat.intPaintAreaM2 = stat.measured ? stat.singleAreaM2 * mode.intFaces : 0;
      stat.extPaintAreaM2 = stat.measured ? stat.singleAreaM2 * mode.extFaces : 0;
      stat.plasterAreaM2 = stat.measured ? stat.singleAreaM2 * (mode.intFaces + mode.extFaces) : 0;
      stat.plasterKg = stat.plasterAreaM2 * PLASTER_KG_PER_M2;
      stat.intPaintLiters = stat.intPaintAreaM2 * PAINT_INT_L_PER_M2 * coats;
      stat.extPaintLiters = stat.extPaintAreaM2 * PAINT_EXT_L_PER_M2 * coats;

      if (!stat.measured) continue;
      interiorPaintAreaM2 += stat.intPaintAreaM2;
      exteriorPaintAreaM2 += stat.extPaintAreaM2;
      totalPlasterAreaM2 += stat.plasterAreaM2;
    }

    // Tuğla adetleri (yalnızca kolonsuz ve boşluksuz net duvar hacminden!)
    const brick10Count = brick10VolM3 > 0 ? Math.ceil(brick10VolM3 / BRICK_10_VOL_M3) : 0;
    const brick20Count = brick20VolM3 > 0 ? Math.ceil(brick20VolM3 / BRICK_20_VOL_M3) : 0;

    // Alçı & Boya miktarları
    const plasterKg = totalPlasterAreaM2 * PLASTER_KG_PER_M2;
    const intPaintLiters = interiorPaintAreaM2 * PAINT_INT_L_PER_M2 * coats;
    const extPaintLiters = exteriorPaintAreaM2 * PAINT_EXT_L_PER_M2 * coats;
    const totalPaintLiters = intPaintLiters + extPaintLiters;

    const calibrated = Boolean(mpp);
    const hasData = calibrated || hasAnyMeasuredWall || hasAnyMeasuredCol;

    return {
      calibrated,
      hasData,
      mpp,
      pxPerMeter: mpp ? 1 / mpp : null,
      refPx,
      refLengthM: getReferenceMeters(),
      wallStats,
      columnStats,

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
  function updateInspector() {
    const m = computeMetrics();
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
    doorCountVal.textContent = String(m.doorCount);
    windowCountVal.textContent = String(m.windowCount);
    paintCoatNote.textContent = `${m.coats} kat`;

    wallSurfaceBreakdownVal.textContent =
      `İç-İç: ${m.surfaceCounts.int_int} • İç-Dış: ${m.surfaceCounts.int_ext} • Dış-Dış: ${m.surfaceCounts.ext_ext}`;

    if (!m.hasData) {
      totalWallLengthVal.textContent = '—';
      wallSplitLenSub.textContent = `Toplam ${m.wallCount} duvar`;
      netWallVolumeVal.textContent = '—';
      netWallAreaSub.textContent = 'Net tek yüz: —';

      columnSummaryVal.textContent = '—';
      doorSummaryVal.textContent = '—';
      windowSummaryVal.textContent = '—';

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
        ? `${formatMeters(m.columnTotalLenM)} (${formatArea(m.columnTotalAreaSingleM2)})`
        : '0.00 m';
      doorSummaryVal.textContent = m.doorCount > 0
        ? `${formatMeters(m.doorTotalLenM)} (${formatArea(m.doorTotalAreaM2)})`
        : '0.00 m';
      windowSummaryVal.textContent = m.windowCount > 0
        ? `${formatMeters(m.windowTotalLenM)} (${formatArea(m.windowTotalAreaM2)})`
        : '0.00 m';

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

    renderSelectedEditor(m);
    renderItemList(m);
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
      const ws = metrics.wallStats.get(item.id);
      const autoLenM = mpp ? getLinePixelLength(item) * mpp : null;
      const effLenM = getEffectiveLengthM(item, mpp);
      const effHeightM = getEffectiveHeightM(item);
      const effBrick = getEffectiveBrickType(item);
      const surfMode = getSurfaceMode(item.surfaceType);
      const isThinWall = item.thicknessCm < 20;
      const isCustomLen = item.kind !== 'reference' && Number.isFinite(item.customLengthM) && item.customLengthM > 0;

      let wallCalcHtml = '';
      if (ws && ws.measured) {
        const brickCount = ws.netVolM3 > 0 ? Math.ceil(ws.netVolM3 / getBrickUnitVolume(effBrick)) : 0;
        const wPlasterKg = ws.netAreaM2 * 2 * PLASTER_KG_PER_M2;
        const wIntPaintL = ws.netAreaM2 * surfMode.intFaces * PAINT_INT_L_PER_M2 * metrics.coats;
        const wExtPaintL = ws.netAreaM2 * surfMode.extFaces * PAINT_EXT_L_PER_M2 * metrics.coats;
        wallCalcHtml = `
          <div class="editor-note editor-note-info">
            Net Alan: <strong>${formatArea(ws.netAreaM2)}</strong> • Hacim: <strong>${formatVolume(ws.netVolM3)}</strong> •
            Tuğla (${effBrick}'lik): <strong>${formatInt(brickCount)} adet</strong><br/>
            Alçı: <strong>${formatKg(wPlasterKg)}</strong> • İç Boya: <strong>${formatLiters(wIntPaintL)}</strong> • Dış Boya: <strong>${formatLiters(wExtPaintL)}</strong>
          </div>`;
      }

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

        ${wallCalcHtml}
      `;

      // Yüzey seçimi (İç-İç / İç-Dış / Dış-Dış)
      editorBody.querySelectorAll('[data-ed-surface]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const newSurface = btn.dataset.edSurface;
          if (item.surfaceType === newSurface) return;
          pushHistory();
          item.surfaceType = newSurface;
          updateAll();
        });
      });

      const applyThickness = (newThick) => {
        if (!Number.isFinite(newThick) || newThick < 5) return;
        pushHistory();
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
        updateAll();
      };

      // Hızlı kalınlık butonları (10 / 15 / 20 cm)
      editorBody.querySelectorAll('[data-ed-thick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.edThick);
          if (item.thicknessCm !== val) applyThickness(val);
        });
      });

      // Tuğla butonları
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
        edLengthInput.addEventListener('change', () => {
          const v = parseFloat(edLengthInput.value);
          pushHistory();
          item.customLengthM = Number.isFinite(v) && v > 0 ? v : null;
          updateAll();
        });
      }

      const edResetLenBtn = document.getElementById('edResetLenBtn');
      if (edResetLenBtn) {
        edResetLenBtn.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      const edHeightInput = document.getElementById('edHeightInput');
      edHeightInput.addEventListener('change', () => {
        const v = parseFloat(edHeightInput.value);
        if (Number.isFinite(v) && v > 0) {
          pushHistory();
          item.heightM = v;
          updateAll();
        }
      });

      const edResetHeightBtn = document.getElementById('edResetHeightBtn');
      if (edResetHeightBtn) {
        edResetHeightBtn.addEventListener('click', () => {
          pushHistory();
          item.heightM = null;
          updateAll();
        });
      }

      const edThicknessInput = document.getElementById('edThicknessInput');
      edThicknessInput.addEventListener('change', () => {
        applyThickness(parseFloat(edThicknessInput.value));
      });

      return;
    }

    if (item.kind === 'column') {
      const colStat = metrics.columnStats.get(item.id);
      const autoLenM = mpp ? getLinePixelLength(item) * mpp : null;
      const effLenM = getEffectiveLengthM(item, mpp);
      const effHeightM = getEffectiveHeightM(item);
      const surfMode = getSurfaceMode(item.surfaceType);
      const isCustomLen = Number.isFinite(item.customLengthM) && item.customLengthM > 0;
      const countedWalls = getAllCountedWalls();

      const deductMode = item.deductMode || (item.linkedWallId ? 'wall' : 'auto');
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

      let colCalcHtml = '';
      if (effLenM !== null) {
        const singleAreaM2 = effLenM * effHeightM;
        const cPlasterKg = singleAreaM2 * 2 * PLASTER_KG_PER_M2;
        const cIntPaintL = singleAreaM2 * surfMode.intFaces * PAINT_INT_L_PER_M2 * metrics.coats;
        const cExtPaintL = singleAreaM2 * surfMode.extFaces * PAINT_EXT_L_PER_M2 * metrics.coats;
        const deductLine = colStat && colStat.deductedVolM3 > 0
          ? `<br/>Tuğladan düşülen: <strong>-${formatVolume(colStat.deductedVolM3)} (-${formatInt(colStat.deductedBricks)} adet ${colStat.deductedBrickType}'lik tuğla)</strong>`
          : '';
        colCalcHtml = `
          <div class="editor-note editor-note-info">
            Alan (tek yüz): <strong>${formatArea(singleAreaM2)}</strong> • Alçı (2 yüz): <strong>${formatKg(cPlasterKg)}</strong><br/>
            İç Boya: <strong>${formatLiters(cIntPaintL)}</strong> • Dış Boya: <strong>${formatLiters(cExtPaintL)}</strong>${deductLine}
          </div>`;
      }

      editorBody.innerHTML = `
        <div class="param-grid">
          <div class="param-field param-field-full">
            <label>Kolon Yüzeyi (Boya Seçimi)</label>
            <div class="segmented segmented-3">
              <button type="button" class="seg-btn ${item.surfaceType === 'int_int' ? 'active' : ''}" data-ed-col-surface="int_int">İç - İç</button>
              <button type="button" class="seg-btn ${item.surfaceType === 'int_ext' ? 'active' : ''}" data-ed-col-surface="int_ext">İç - Dış</button>
              <button type="button" class="seg-btn ${item.surfaceType === 'ext_ext' ? 'active' : ''}" data-ed-col-surface="ext_ext">Dış - Dış</button>
            </div>
            <div class="editor-note editor-note-info" style="margin-top:4px">${surfMode.desc}</div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edColLen">Uzunluk</label>
              ${isCustomLen ? '<button type="button" class="mini-reset" id="edResetColLen">Oto</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edColLen" step="0.01" min="0.01"
                value="${effLenM !== null ? effLenM.toFixed(2) : ''}"
                placeholder="${autoLenM ? autoLenM.toFixed(2) : 'Ölçek yok'}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field">
            <div class="label-with-reset">
              <label for="edColHeight">Yükseklik</label>
              ${item.heightM ? '<button type="button" class="mini-reset" id="edResetColHeight">Vars.</button>' : ''}
            </div>
            <div class="input-suffix">
              <input type="number" id="edColHeight" step="0.05" min="0.1" value="${effHeightM.toFixed(2)}" />
              <span>m</span>
            </div>
          </div>

          <div class="param-field param-field-full">
            <label for="edColWallSelect">Tuğla &amp; Hacimden Düşüleceği Duvar</label>
            <select id="edColWallSelect" class="select-field">
              <option value="auto" ${curSelectVal === 'auto' ? 'selected' : ''}>Otomatik (Duvarlardan Düş)</option>
              <option value="none" ${curSelectVal === 'none' ? 'selected' : ''}>Bağımsız (Duvardan Düşme)</option>
              ${wallOptionsHtml}
            </select>
          </div>
        </div>

        <div class="editor-note editor-note-warn">
          Kolonlarda tuğla kullanılmaz — bu kolonun hacmi duvar hacminden ve tuğla sayısından düşülür, alanı alçı ve boyaya dahil edilir.
        </div>

        ${colCalcHtml}
      `;

      editorBody.querySelectorAll('[data-ed-col-surface]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const newSurface = btn.dataset.edColSurface;
          if (item.surfaceType === newSurface) return;
          pushHistory();
          item.surfaceType = newSurface;
          updateAll();
        });
      });

      document.getElementById('edColLen').addEventListener('change', (e) => {
        const v = parseFloat(e.target.value);
        pushHistory();
        item.customLengthM = Number.isFinite(v) && v > 0 ? v : null;
        updateAll();
      });

      const resetColLen = document.getElementById('edResetColLen');
      if (resetColLen) {
        resetColLen.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      document.getElementById('edColHeight').addEventListener('change', (e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v) && v > 0) {
          pushHistory();
          item.heightM = v;
          updateAll();
        }
      });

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

    // Kapı / Pencere Düzenleyici
    if (item.kind === 'door' || item.kind === 'window') {
      const effLenM = getEffectiveLengthM(item, mpp);
      const effHeightM = getEffectiveHeightM(item);
      const isCustomLen = Number.isFinite(item.customLengthM) && item.customLengthM > 0;
      const countedWalls = getAllCountedWalls();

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

        ${effLenM !== null
          ? `<div class="editor-note editor-note-info">Boşluk Alanı: <strong>${formatArea(effLenM * effHeightM)}</strong></div>`
          : ''}
      `;

      document.getElementById('edOpWidth').addEventListener('change', (e) => {
        const v = parseFloat(e.target.value);
        pushHistory();
        item.customLengthM = Number.isFinite(v) && v > 0 ? v : null;
        updateAll();
      });

      const resetOpLen = document.getElementById('edResetOpLen');
      if (resetOpLen) {
        resetOpLen.addEventListener('click', () => {
          pushHistory();
          item.customLengthM = null;
          updateAll();
        });
      }

      document.getElementById('edOpHeight').addEventListener('change', (e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v) && v > 0) {
          pushHistory();
          item.heightM = v;
          updateAll();
        }
      });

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

      const lenM = getEffectiveLengthM(item, mpp);
      primaryVal = lenM !== null ? formatMeters(lenM) : `${Math.round(getLinePixelLength(item))} px`;

      if (item.kind === 'wall' || item.kind === 'reference') {
        const surfLabel = getSurfaceMode(item.surfaceType).label;
        const brick = getEffectiveBrickType(item);
        subText = `${surfLabel} • ${item.thicknessCm} cm • h:${getEffectiveHeightM(item).toFixed(2)}m • ${brick}'lik`;
      } else if (item.kind === 'column') {
        const surfLabel = getSurfaceMode(item.surfaceType).label;
        const h = getEffectiveHeightM(item);
        const linkedWall = item.linkedWallId
          ? getAllCountedWalls().find((x) => x.id === item.linkedWallId)
          : null;
        const linkText = item.deductMode === 'none'
          ? 'Bağımsız'
          : (linkedWall ? `${getItemShortTag(linkedWall)}'den düşülür` : 'Duvarlardan düşülür');
        subText = `${surfLabel} • h:${h.toFixed(2)}m • ${linkText}`;
      } else {
        const h = getEffectiveHeightM(item);
        const linkedWall = item.linkedWallId
          ? getAllCountedWalls().find((x) => x.id === item.linkedWallId)
          : null;
        const linked = linkedWall ? getItemShortTag(linkedWall) : 'Genel';
        subText = `h: ${h.toFixed(2)} m • ${linked}`;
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

  function drawLineItemOnContext(targetCtx, item, opts) {
    const { lineWidth, fontSize, isSelected, isHighlighted, tag, mpp, showLabel, previewOnly } = opts;
    const [p1, p2] = item.points;
    const style = getItemStyle(item);

    targetCtx.save();
    targetCtx.lineCap = item.kind === 'column' ? 'butt' : 'round';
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
    targetCtx.lineWidth = item.kind === 'column' ? lineWidth * 1.35 : lineWidth;
    if (item.kind === 'reference' || previewOnly) {
      targetCtx.setLineDash([lineWidth * 2.5, lineWidth * 1.4]);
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
      } else if (!previewOnly && item.kind === 'column') {
        const surfShort = getSurfaceMode(item.surfaceType).label;
        extra = ` • ${surfShort}`;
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
      if (it.kind === 'reference' || it.kind === 'wall') return 1;
      return 2;
    };
    const orderedItems = [...state.items].sort((a, b) => orderRank(a) - orderRank(b));

    for (const item of orderedItems) {
      const isSelected = item.id === state.selectedItemId;
      const isHighlighted = item.id === state.hoveredItemId || item.id === state.listHoveredItemId;
      const tag = getItemShortTag(item);
      drawLineItemOnContext(ctx, item, {
        lineWidth,
        fontSize,
        isSelected,
        isHighlighted,
        tag,
        mpp,
        showLabel: state.showLabels || isSelected || isHighlighted,
        previewOnly: false,
      });
    }

    // 2-nokta canlı önizleme
    if (state.pendingFirstPoint && state.cursorImgPoint && isDrawingTool(state.tool)) {
      const p1 = state.pendingFirstPoint;
      const resolved = resolveSecondPoint(p1, state.cursorImgPoint);
      const p2 = resolved.pt;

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

    for (const item of state.items) {
      drawLineItemOnContext(octx, item, {
        lineWidth,
        fontSize,
        isSelected: false,
        isHighlighted: false,
        tag: getItemShortTag(item),
        mpp,
        showLabel: state.showLabels,
        previewOnly: false,
      });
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
    const openings = state.items.filter((it) => it.kind === 'door' || it.kind === 'window');

    const rows = [];

    // BÖLÜM 1: GENEL METRAJ ÖZETİ
    rows.push(csvRow(['KAT PLANI DETAYLI METRAJ VE MALZEME RAPORU']));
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
    rows.push(csvRow(['Kolon Sayısı', m.columnCount, 'adet', `Toplam uzunluk: ${csvNum(m.columnTotalLenM, 2)} m | Tek yüz alan: ${csvNum(m.columnTotalAreaSingleM2, 2)} m²`]));
    rows.push(csvRow(['Kapı Sayısı', m.doorCount, 'adet', `Toplam genişlik: ${csvNum(m.doorTotalLenM, 2)} m | Boşluk: ${csvNum(m.doorTotalAreaM2, 2)} m²`]));
    rows.push(csvRow(['Pencere Sayısı', m.windowCount, 'adet', `Toplam genişlik: ${csvNum(m.windowTotalLenM, 2)} m | Boşluk: ${csvNum(m.windowTotalAreaM2, 2)} m²`]));
    rows.push('');

    // BÖLÜM 2: MALZEME İHTİYAÇ ÖZETİ
    rows.push(csvRow(['2. MALZEME İHTİYAÇ ÖZETİ', 'Miktar', 'Birim', 'Esas Alan / Hacim', 'Hesap Sabiti']));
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

    // BÖLÜM 4: KOLON BAZLI DETAYLI CETVEL
    rows.push(csvRow(['4. KOLON BAZLI DETAYLI METRAJ (Tuğla Hariç, Alçı & Boyaya Dahil)']));
    rows.push(csvRow([
      'Kod', 'Ad', 'Yüzey Tipi', 'Uzunluk (m)', 'Yükseklik (m)', 'Tek Yüz Alan (m²)',
      'Düşüldüğü Duvar', 'Tuğladan Düşülen Hacim (m³)', 'Düşülen Tuğla (adet)',
      'Alçı Yüzeyi 2 Yüz (m²)', 'Alçı (kg)',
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
        getSurfaceMode(cs.surfaceType).label,
        csvNum(cs.lenM, 2),
        csvNum(cs.heightM, 2),
        csvNum(cs.singleAreaM2, 2),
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
      'TOPLAM', `${m.columnCount} kolon`, '-',
      csvNum(m.columnTotalLenM, 2), '-',
      csvNum(m.columnTotalAreaSingleM2, 2), '-',
      csvNum(colDeductVolSum, 3), colDeductBrickSum,
      csvNum(colPlasterAreaSum, 2), csvNum(colPlasterKgSum, 1),
      csvNum(colIntAreaSum, 2), csvNum(colIntLSum, 2),
      csvNum(colExtAreaSum, 2), csvNum(colExtLSum, 2),
    ]));
    rows.push('');

    // BÖLÜM 5: KAPI VE PENCERE BOŞLUKLARI
    rows.push(csvRow(['5. KAPI VE PENCERE BOŞLUK LİSTESİ']));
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
    } else if (state.tool === 'column') {
      const nearestWall = findNearestWallForOpening(p1, p2);
      const colItem = {
        id,
        kind: 'column',
        points: [p1, p2],
        surfaceType: nearestWall ? nearestWall.surfaceType : state.defaultWallSurface,
        linkedWallId: nearestWall ? nearestWall.id : null,
        deductMode: nearestWall ? 'wall' : 'auto',
        heightM: null,
        customLengthM: null,
      };
      pushHistory();
      state.items.push(colItem);
      state.selectedItemId = colItem.id;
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
    if (screenDist < 5) {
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
    const val = parseFloat(refLengthInput.value);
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
      const val = parseFloat(inputEl.value);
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

  defaultWallSurfaceSelect.addEventListener('change', () => {
    state.defaultWallSurface = defaultWallSurfaceSelect.value;
  });

  deductOpeningsToggle.addEventListener('change', () => {
    state.deductOpenings = deductOpeningsToggle.checked;
    updateInspector();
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
