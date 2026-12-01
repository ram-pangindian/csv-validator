const HR_SOURCE_HEADERS = [
  "ID",
  "URL",
  "Folder Name",
  "File Name",
  "File Content",
  "Predicted Label",
  "Actual Label",
  "Reason for Correction",
  "Status"
];

const PREDICTED_LABEL_HEADER = "Predicted Label";
const MAX_REASON_LENGTH = 500;

function isHrSourceSchema(headers) {
  return HR_SOURCE_HEADERS.every((header) => headers.includes(header));
}

export class CsvValidationError extends Error {
  constructor(message, rowNumber = null, columnName = null) {
    super(message);
    this.name = "CsvValidationError";
    this.rowNumber = rowNumber;
    this.columnName = columnName;
  }
}

export function parseCsvText(text) {
  const normalizedText = String(text).replace(/^\uFEFF/, "");

  if (!normalizedText.trim()) {
    throw new CsvValidationError("The CSV file is empty.", 1);
  }

  const delimiter = detectDelimiter(normalizedText);
  const records = parseRecords(normalizedText, delimiter);

  if (records.length === 0) {
    throw new CsvValidationError("The CSV file does not contain headers.", 1);
  }

  const headers = records.shift();
  validateHeaders(headers);

  if (records.length === 0) {
    throw new CsvValidationError(
      "The CSV file contains headers but no data rows.",
      2
    );
  }

  const rows = records.map((record, recordIndex) => {
    if (record.length !== headers.length) {
      throw new CsvValidationError(
        `Row has ${record.length} fields but the header has ${headers.length} fields.`,
        recordIndex + 2
      );
    }

    return Object.fromEntries(
      headers.map((header, columnIndex) => [header, record[columnIndex]])
    );
  });

  const blankRows = rows.filter((row) =>
    Object.values(row).every((value) => value.trim() === "")
  );

  if (blankRows.length === rows.length) {
    throw new CsvValidationError(
      "The CSV file contains no usable data rows.",
      2
    );
  }

  return {
    delimiter,
    headers,
    rows,
    labelColumn: PREDICTED_LABEL_HEADER
  };
}

function detectDelimiter(text) {
  const candidates = [",", ";", "\t"];
  const firstRecord = readFirstRecord(text);

  let bestDelimiter = ",";
  let bestCount = -1;

  for (const delimiter of candidates) {
    const count = countUnquotedCharacters(firstRecord, delimiter);
    if (count > bestCount) {
      bestCount = count;
      bestDelimiter = delimiter;
    }
  }

  if (bestCount === 0) {
    throw new CsvValidationError(
      "No supported CSV delimiter was detected in the header.",
      1
    );
  }

  return bestDelimiter;
}

function readFirstRecord(text) {
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '"') {
      if (quoted && text[index + 1] === '"') {
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (text[index] === "\n" || text[index] === "\r")) {
      return text.slice(0, index);
    }
  }

  return text;
}

function countUnquotedCharacters(text, character) {
  let count = 0;
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '"') {
      if (quoted && text[index + 1] === '"') {
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && text[index] === character) {
      count += 1;
    }
  }

  return count;
}

function parseRecords(text, delimiter) {
  const records = [];
  let record = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      record.push(field);
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") {
        index += 1;
      }

      record.push(field);
      field = "";

      if (record.some((value) => value !== "")) {
        records.push(record);
      }

      record = [];
    } else {
      field += character;
    }
  }

  if (quoted) {
    throw new CsvValidationError(
      "The CSV contains an unterminated quoted field.",
      null
    );
  }

  record.push(field);
  if (record.some((value) => value !== "")) {
    records.push(record);
  }

  return records;
}

function validateHeaders(headers) {
  if (headers.length === 0) {
    throw new CsvValidationError("The CSV file does not contain headers.", 1);
  }

  const seenHeaders = new Set();

  for (let index = 0; index < headers.length; index += 1) {
    const header = headers[index];

    if (header.trim() === "") {
      throw new CsvValidationError(
        "Header names must not be empty.",
        1,
        `Column ${index + 1}`
      );
    }

    if (seenHeaders.has(header)) {
      throw new CsvValidationError(
        `Duplicate header "${header}".`,
        1,
        header
      );
    }

    seenHeaders.add(header);
  }

  if (!seenHeaders.has(PREDICTED_LABEL_HEADER)) {
    throw new CsvValidationError(
      `The CSV must include the exact "${PREDICTED_LABEL_HEADER}" header.`,
      1,
      PREDICTED_LABEL_HEADER
    );
  }
}

export function detectLabelColumn(headers) {
  return headers.includes(PREDICTED_LABEL_HEADER)
    ? PREDICTED_LABEL_HEADER
    : null;
}

export function validateLabelColumn(
  parsedCsv,
  labelColumn = PREDICTED_LABEL_HEADER
) {
  if (labelColumn !== PREDICTED_LABEL_HEADER) {
    throw new CsvValidationError(
      `Only the "${PREDICTED_LABEL_HEADER}" classification column is supported.`,
      1,
      PREDICTED_LABEL_HEADER
    );
  }

  if (!parsedCsv.headers.includes(PREDICTED_LABEL_HEADER)) {
    throw new CsvValidationError(
      `The CSV must include the exact "${PREDICTED_LABEL_HEADER}" header.`,
      1,
      PREDICTED_LABEL_HEADER
    );
  }

  const hasLabelValue = parsedCsv.rows.some(
    (row) => String(row[PREDICTED_LABEL_HEADER] ?? "").trim() !== ""
  );

  if (!hasLabelValue) {
    throw new CsvValidationError(
      `The "${PREDICTED_LABEL_HEADER}" column is empty for every row.`,
      2,
      PREDICTED_LABEL_HEADER
    );
  }

  return true;
}

const ENTRY_ID_SECTION_HEADING = "## To be used in dropdowns";

export function parseEntryIdList(markdown) {
  const lines = String(markdown).split(/\r?\n/);
  const sectionStart = lines.findIndex(
    (line) => line.trim() === ENTRY_ID_SECTION_HEADING
  );

  if (sectionStart < 0) {
    throw new CsvValidationError(
      `The entry_id_list.md file is missing the "${ENTRY_ID_SECTION_HEADING.slice(3)}" section.`
    );
  }

  const entryIds = [];
  const seenEntryIds = new Set();

  for (const line of lines.slice(sectionStart + 1)) {
    const trimmedLine = line.trim();
    if (/^#{1,6}(?:\s|$)/.test(trimmedLine)) {
      break;
    }
    if (trimmedLine === "" || seenEntryIds.has(line)) {
      continue;
    }

    seenEntryIds.add(line);
    entryIds.push(line);
  }

  if (entryIds.length === 0) {
    throw new CsvValidationError(
      "The entry_id_list.md dropdown section contains no usable entries."
    );
  }

  entryIds.sort((left, right) => {
    const normalizedLeft = left.toLowerCase();
    const normalizedRight = right.toLowerCase();
    if (normalizedLeft < normalizedRight) {
      return -1;
    }
    if (normalizedLeft > normalizedRight) {
      return 1;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  });

  return entryIds;
}

export async function loadEntryIdList() {
  let response;
  try {
    response = await fetch(new URL("./entry_id_list.md", import.meta.url));
  } catch (error) {
    const reason = error instanceof Error ? ` ${error.message}` : "";
    throw new CsvValidationError(
      `Could not load entry_id_list.md.${reason}`
    );
  }

  if (!response.ok) {
    throw new CsvValidationError(
      `Could not load entry_id_list.md (HTTP ${response.status}). ` +
      "Ensure it is served alongside the validator."
    );
  }

  let markdown;
  try {
    markdown = await response.text();
  } catch (error) {
    const reason = error instanceof Error ? ` ${error.message}` : "";
    throw new CsvValidationError(
      `Could not read entry_id_list.md.${reason}`
    );
  }

  return parseEntryIdList(markdown);
}

export function buildCsvOutput(parsedCsv) {
  if (!parsedCsv || !Array.isArray(parsedCsv.headers) ||
      !Array.isArray(parsedCsv.rows) ||
      !parsedCsv.headers.includes(parsedCsv.labelColumn)) {
    throw new CsvValidationError("Validated CSV data is unavailable for export.");
  }

  const headers = [...parsedCsv.headers];
  const rowStates = parsedCsv.rows.map((sourceRow, rowIndex) =>
    parsedCsv.rowStates?.[rowIndex] ?? {
      decision: "no_decision",
      correctedLabel: null,
      reason: sourceRow["Reason for Correction"]
    }
  );
  const reasonHeader = "Reason for Correction";
  const hasReasonHeader = headers.includes(reasonHeader);
  const needsReasonHeader = !hasReasonHeader && rowStates.some(
    (rowState) =>
      (rowState.decision === "incorrect" || rowState.reasonEdited === true) &&
      String(rowState.reason ?? "") !== ""
  );

  if (needsReasonHeader) {
    const validationStatusIndex = headers.indexOf("validation_status");
    headers.splice(
      validationStatusIndex === -1 ? headers.length : validationStatusIndex,
      0,
      reasonHeader
    );
  }
  if (!headers.includes("validation_status")) {
    headers.push("validation_status");
  }

  const isHrSource = isHrSourceSchema(parsedCsv.headers);
  const labelColumn = isHrSource
    ? "Predicted Label"
    : parsedCsv.labelColumn;
  const correctionChoices = parsedCsv.correctionChoices ?? [];

  const rows = parsedCsv.rows.map((sourceRow, rowIndex) => {
    const rowState = rowStates[rowIndex];
    const outputRow = { ...sourceRow };

    if (
      rowState.decision !== "no_decision" &&
      rowState.decision !== "correct" &&
      rowState.decision !== "incorrect"
    ) {
      throw new CsvValidationError(
        "The row has an unsupported validation decision.",
        rowIndex + 2
      );
    }

    if (rowState.decision === "correct" && isHrSource) {
      outputRow["Actual Label"] = String(sourceRow["Predicted Label"] ?? "");
    }

    if (rowState.decision === "incorrect") {
      const correctedLabel = String(rowState.correctedLabel ?? "");
      if (
        correctedLabel.trim() === "" ||
        !correctionChoices.includes(correctedLabel)
      ) {
        throw new CsvValidationError(
          "The row's correction label is empty or is not in the Entry ID list.",
          rowIndex + 2
        );
      }

      const outputLabelColumn = isHrSource ? "Actual Label" : labelColumn;
      outputRow[outputLabelColumn] = correctedLabel;
    }

    if (
      headers.includes(reasonHeader) &&
      (rowState.decision === "incorrect" || rowState.reasonEdited === true) &&
      (rowState.reason !== undefined || rowState.reasonEdited === true)
    ) {
      outputRow[reasonHeader] = String(rowState.reason ?? "");
    }

    outputRow.validation_status = rowState.decision === "no_decision"
      ? "not_validated"
      : "validated";
    return outputRow;
  });

  const delimiter = parsedCsv.delimiter || ",";
  const records = [
    headers.map((header) => escapeCsvField(header, delimiter)),
    ...rows.map((row) =>
      headers.map((header) => escapeCsvField(row[header] ?? "", delimiter))
    )
  ];

  return {
    headers,
    rows,
    text: records.map((record) => record.join(delimiter)).join("\r\n") + "\r\n"
  };
}

export function getValidatedFileName(sourceFileName) {
  const fileName = String(sourceFileName ?? "");
  if (!/\.csv$/i.test(fileName)) {
    throw new CsvValidationError("The source filename must end in .csv.");
  }

  return `${fileName.slice(0, -4)}_validated.csv`;
}

function escapeCsvField(value, delimiter) {
  const text = String(value);
  const needsQuotes =
    text.includes(",") ||
    text.includes(delimiter) ||
    text.includes('"') ||
    text.includes("\r") ||
    text.includes("\n");

  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function decodeCsvFile(file) {
  if (!(file.name || "").toLowerCase().endsWith(".csv")) {
    throw new CsvValidationError(
      "Only files with a .csv extension are supported.",
      null
    );
  }

  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch (error) {
    throw new CsvValidationError(
      `The file "${file.name}" could not be read.`
    );
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    throw new CsvValidationError(
      `The file "${file.name}" is not valid UTF-8.`
    );
  }
}

export function formatValidationError(error) {
  if (!(error instanceof CsvValidationError)) {
    return "An unexpected CSV validation error occurred.";
  }

  const location = [];
  if (error.rowNumber !== null) {
    location.push(`Row ${error.rowNumber}`);
  }
  if (error.columnName) {
    location.push(`Column "${error.columnName}"`);
  }

  return location.length > 0
    ? `${error.message} ${location.join(", ")}`
    : error.message;
}

function initializeValidator() {
  const fileInput = document.querySelector("#csv-file");
  const status = document.querySelector("#status");
  const fileSummary = document.querySelector("#file-summary");
  const tableContainer = document.querySelector("#validation-table-container");
  const validationTable = document.querySelector("#validation-table");
  const tableCaption = document.querySelector("#table-caption");
  const progressCount = document.querySelector("#validation-progress-count");
  const progressBar = document.querySelector("#validation-progress");
  const fileContentDialog = document.querySelector("#file-content-dialog");
  const fileContentDialogTitle = document.querySelector(
    "#file-content-dialog-title"
  );
  const fileContentDialogText = document.querySelector(
    "#file-content-dialog-text"
  );
  const closeFileContentDialogButton = document.querySelector(
    "#close-file-content-dialog"
  );
  const searchInput = document.querySelector("#table-search");
  const statusFilter = document.querySelector("#status-filter");
  const labelFilter = document.querySelector("#label-filter");
  const clearFiltersButton = document.querySelector("#clear-filters");
  const filteredRowCount = document.querySelector("#filtered-row-count");
  const pagination = document.querySelector("#table-pagination");
  const pageSelect = document.querySelector("#page-select");
  const pageButtons = document.querySelector("#page-buttons");
  const exportButton = document.querySelector("#export-csv");
  const exportMessage = document.querySelector("#export-message");
  const emptyState = document.querySelector("#empty-state");
  const uploadGuidance = document.querySelector("#upload-guidance");
  let validatedCsv = null;
  let correctionChoices = [];
  let correctionCatalogError = null;
  let sourceFileName = null;
  let decisionBaseline = "[]";
  let currentPage = 1;
  const pageSize = 25;

  if (!fileInput || !status || !fileSummary ||
      !tableContainer || !validationTable || !tableCaption ||
      !progressCount || !progressBar || !fileContentDialog ||
      !fileContentDialogTitle || !fileContentDialogText ||
      !closeFileContentDialogButton || !searchInput ||
      !statusFilter || !labelFilter || !clearFiltersButton ||
      !filteredRowCount || !pagination || !pageSelect || !pageButtons ||
      !exportButton || !exportMessage ||
      !emptyState || !uploadGuidance) {
    return;
  }

  const missingBrowserFeatures = [];
  if (typeof File === "undefined" ||
      typeof File.prototype.arrayBuffer !== "function") {
    missingBrowserFeatures.push("local file reading");
  }
  if (typeof TextDecoder === "undefined") {
    missingBrowserFeatures.push("UTF-8 text decoding");
  }
  if (typeof Blob === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function" ||
      typeof URL.revokeObjectURL !== "function") {
    missingBrowserFeatures.push("CSV file downloads");
  }
  if (typeof window.confirm !== "function") {
    missingBrowserFeatures.push("replacement confirmations");
  }
  if (typeof fileContentDialog.showModal !== "function" ||
      typeof fileContentDialog.close !== "function") {
    missingBrowserFeatures.push("accessible File Content dialogs");
  }

  if (missingBrowserFeatures.length > 0) {
    fileInput.disabled = true;
    exportButton.disabled = true;
    status.className = "error";
    status.textContent =
      `This browser does not support ${missingBrowserFeatures.join(", ")}. ` +
      "Use an up-to-date browser to work with CSV files.";
    uploadGuidance.textContent =
      "The validator requires modern browser support for local files and downloads.";
    return;
  }

  const tableHead = validationTable.querySelector("thead");
  const tableBody = validationTable.querySelector("tbody");

  const getDecisionSnapshot = () => JSON.stringify(
    (validatedCsv?.rowStates ?? []).map((rowState) => ({
      decision: rowState.decision,
      correctedLabel: rowState.correctedLabel,
      reason: rowState.reason
    }))
  );

  const hasUnsavedChanges = () => {
    if (!validatedCsv) {
      return false;
    }

    const hasPendingCorrection = Array.from(
      tableBody.querySelectorAll('input[type="radio"][value="incorrect"]:checked')
    ).some((radio) =>
      radio.closest("tr")?.querySelector("select[data-correction-labels]")
        ?.value === ""
    );
    return getDecisionSnapshot() !== decisionBaseline || hasPendingCorrection;
  };

  const updateCorrectionDropdowns = (choices) => {
    const dropdowns = document.querySelectorAll(
      "select[data-correction-labels]"
    );

    for (const dropdown of dropdowns) {
      const selectedLabel = dropdown.value;
      dropdown.replaceChildren();

      if (choices.length === 0) {
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Correction choices unavailable";
        dropdown.append(placeholder);
        dropdown.disabled = true;
        continue;
      }

      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Select a correction label";
      dropdown.append(placeholder);

      for (const label of choices) {
        const option = document.createElement("option");
        option.value = label;
        option.textContent = label;
        dropdown.append(option);
      }

      dropdown.value = choices.includes(selectedLabel) ? selectedLabel : "";
      dropdown.disabled = dropdown.matches("[data-correction-labels]") &&
        !dropdown.closest("tr")?.querySelector(
          'input[type="radio"][value="incorrect"]:checked'
        );
    }
  };

  const correctionCatalogPromise = loadEntryIdList()
    .then((choices) => {
      correctionChoices = choices;
      return choices;
    })
    .catch((error) => {
      correctionCatalogError = error;
      console.error("Entry ID catalog loading failed.", error);
      status.className = "error";
      status.textContent =
        `${formatValidationError(error)} ` +
        "Incorrect/replacement choices are disabled. Correct decisions remain available.";
      return [];
    });

  const appendCellValue = (cell, header, rawValue, rowIndex) => {
    const value = String(rawValue ?? "");

    if (header === "URL") {
      let sourceUrl;
      try {
        sourceUrl = new URL(value);
      } catch {
        cell.textContent = value.trim() === "" ? "" : "Link unavailable";
        return;
      }

      if (sourceUrl.protocol === "http:" || sourceUrl.protocol === "https:") {
        const link = document.createElement("a");
        link.href = sourceUrl.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open link";
        cell.append(link);
        return;
      }

      cell.textContent = value.trim() === "" ? "" : "Link unavailable";
      return;
    }

    if (header === "File Content") {
      const sourceId = String(validatedCsv.rows[rowIndex]["ID"] ?? "");
      const viewContentButton = document.createElement("button");
      viewContentButton.type = "button";
      viewContentButton.dataset.viewContent = "true";
      viewContentButton.textContent = "View content";
      viewContentButton.setAttribute("aria-haspopup", "dialog");
      viewContentButton.setAttribute("aria-controls", "file-content-dialog");
      viewContentButton.setAttribute(
        "aria-label",
        sourceId
          ? `View file content for ID ${sourceId}`
          : `View file content for row ${rowIndex + 1}`
      );
      cell.append(viewContentButton);
      return;
    }

    cell.textContent = value;
  };

  const createRowAction = (rowIndex, predictedLabel, reason) => {
    const fieldset = document.createElement("fieldset");
    const legend = document.createElement("legend");
    const correctId = `row-${rowIndex}-correct`;
    const incorrectId = `row-${rowIndex}-incorrect`;
    const reasonId = `row-${rowIndex}-reason`;
    const radioName = `row-${rowIndex}-decision`;
    const correctRadio = document.createElement("input");
    const incorrectRadio = document.createElement("input");
    const correctLabel = document.createElement("label");
    const incorrectLabel = document.createElement("label");
    const correctionSelect = document.createElement("select");
    const reasonField = document.createElement("div");
    const reasonLabel = document.createElement("label");
    const reasonInput = document.createElement("textarea");
    const reasonCounter = document.createElement("output");
    const decisionControls = document.createElement("div");
    const decisionOptions = document.createElement("div");
    const undoButton = document.createElement("button");

    fieldset.className = "row-action-set";
    legend.textContent = "Decision";
    decisionControls.className = "row-action-controls";
    decisionOptions.className = "row-action-options";

    correctRadio.type = "radio";
    correctRadio.id = correctId;
    correctRadio.name = radioName;
    correctRadio.value = "correct";
    correctRadio.setAttribute("aria-label", `Confirm ${predictedLabel}`);
    correctRadio.disabled = predictedLabel.trim() === "";
    if (correctRadio.disabled) {
      correctRadio.title = "An empty predicted label cannot be confirmed.";
    }
    correctLabel.htmlFor = correctId;
    correctLabel.textContent = "Correct";

    incorrectRadio.type = "radio";
    incorrectRadio.id = incorrectId;
    incorrectRadio.name = radioName;
    incorrectRadio.value = "incorrect";
    incorrectRadio.setAttribute("aria-label", "Choose replacement label");
    incorrectRadio.disabled = correctionChoices.length === 0;
    if (incorrectRadio.disabled) {
      incorrectRadio.title =
        "Correction choices are unavailable; confirming a prediction remains possible.";
    }
    incorrectLabel.htmlFor = incorrectId;
    incorrectLabel.textContent = "Incorrect";

    correctionSelect.dataset.correctionLabels = "true";
    correctionSelect.setAttribute("aria-label", "Replacement label");
    correctionSelect.disabled = true;

    reasonField.className = "correction-reason";
    reasonField.dataset.correctionReasonField = "true";
    reasonField.hidden = true;
    reasonLabel.htmlFor = reasonId;
    reasonLabel.textContent = "Reason for Correction (optional)";
    reasonInput.id = reasonId;
    reasonInput.dataset.correctionReason = "true";
    reasonInput.rows = 2;
    reasonInput.maxLength = MAX_REASON_LENGTH;
    reasonInput.placeholder = "Enter an optional reason";
    reasonInput.value = String(reason ?? "");
    reasonCounter.id = `${reasonId}-count`;
    reasonCounter.className = "reason-character-count";
    reasonCounter.setAttribute("for", reasonId);
    reasonCounter.setAttribute("aria-live", "off");
    reasonInput.setAttribute("aria-describedby", reasonCounter.id);
    reasonCounter.textContent =
      `${reasonInput.value.length} / ${MAX_REASON_LENGTH} characters`;
    reasonField.append(reasonLabel, reasonInput, reasonCounter);

    undoButton.type = "button";
    undoButton.className = "undo-decision-button";
    undoButton.dataset.clearDecision = "true";
    undoButton.textContent = "Undo";
    undoButton.setAttribute("aria-label", "Undo validation decision");
    undoButton.title = "Undo validation decision";
    undoButton.disabled = true;

    decisionOptions.append(
      correctRadio,
      correctLabel,
      incorrectRadio,
      incorrectLabel
    );
    decisionControls.append(decisionOptions, undoButton);
    fieldset.append(
      legend,
      decisionControls,
      correctionSelect,
      reasonField
    );
    return fieldset;
  };

  const updateProgress = () => {
    const total = validatedCsv?.rows.length ?? 0;
    const validatedCount = validatedCsv?.rowStates.filter(
      (rowState) => rowState.validationStatus === "validated"
    ).length ?? 0;
    const percentage = total > 0
      ? Math.round((validatedCount / total) * 100)
      : 0;

    progressCount.textContent =
      `${validatedCount} of ${total} rows validated (${percentage}%).`;
    progressBar.max = total;
    progressBar.value = validatedCount;
    progressBar.textContent = `${percentage}%`;
  };

  const getCurrentCorrectedLabel = (rowIndex) => {
    const sourceRow = validatedCsv.rows[rowIndex];
    const rowState = validatedCsv.rowStates[rowIndex];

    if (rowState.decision === "incorrect") {
      return rowState.correctedLabel ?? "";
    }

    if (rowState.decision === "correct") {
      return String(sourceRow[validatedCsv.labelColumn] ?? "");
    }

    if (validatedCsv.headers.includes("Actual Label")) {
      return String(sourceRow["Actual Label"] ?? "");
    }

    return String(sourceRow[validatedCsv.labelColumn] ?? "");
  };

  const getUniqueLabels = (values) => {
    const labels = [];
    const seenLabels = new Set();

    for (const rawValue of values) {
      const label = String(rawValue ?? "");
      if (label.trim() === "" || seenLabels.has(label)) {
        continue;
      }

      seenLabels.add(label);
      labels.push(label);
    }

    return labels;
  };

  const renderLabelFilter = () => {
    const selectedValue = labelFilter.value;
    labelFilter.replaceChildren();

    const allLabelsOption = document.createElement("option");
    allLabelsOption.value = "all";
    allLabelsOption.textContent = "All labels";
    labelFilter.append(allLabelsOption);

    if (!validatedCsv) {
      return;
    }

    const originalLabels = getUniqueLabels(
      validatedCsv.rows.map((row) => row[validatedCsv.labelColumn])
    );
    const correctedLabels = getUniqueLabels([
      ...validatedCsv.rows.map((row, rowIndex) =>
        getCurrentCorrectedLabel(rowIndex)
      ),
      ...correctionChoices
    ]);

    const appendLabelGroup = (groupName, prefix, labels) => {
      if (labels.length === 0) {
        return;
      }

      const group = document.createElement("optgroup");
      group.label = groupName;

      for (const label of labels) {
        const option = document.createElement("option");
        option.value = `${prefix}:${label}`;
        option.textContent = label;
        group.append(option);
      }

      labelFilter.append(group);
    };

    appendLabelGroup("Original labels", "original", originalLabels);
    appendLabelGroup("Corrected labels", "corrected", correctedLabels);

    const hasSelectedValue = Array.from(labelFilter.options).some(
      (option) => option.value === selectedValue
    );
    labelFilter.value = hasSelectedValue ? selectedValue : "all";
  };

  const renderPagination = (matchingCount) => {
    const pageCount = Math.ceil(matchingCount / pageSize);
    currentPage = Math.min(currentPage, Math.max(pageCount, 1));
    pageButtons.replaceChildren();
    pageSelect.replaceChildren();

    if (pageCount === 0) {
      pagination.hidden = true;
      return;
    }

    for (let page = 1; page <= pageCount; page += 1) {
      const option = document.createElement("option");
      option.value = String(page);
      option.textContent = `Page ${page}`;
      pageSelect.append(option);
    }
    pageSelect.value = String(currentPage);

    const addPageButton = (label, page, options = {}) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.page = String(page);
      button.textContent = label;
      button.setAttribute(
        "aria-label",
        options.pageLabel ?? `${label} page`
      );
      if (options.current) {
        button.setAttribute("aria-current", "page");
      }
      if (options.disabled) {
        button.disabled = true;
      }
      pageButtons.append(button);
    };

    addPageButton("First", 1, {
      pageLabel: "First page",
      disabled: currentPage === 1
    });
    addPageButton("Previous", Math.max(currentPage - 1, 1), {
      pageLabel: "Previous page",
      disabled: currentPage === 1
    });

    const numberedPages = new Set([1, pageCount]);
    for (
      let page = Math.max(2, currentPage - 1);
      page <= Math.min(pageCount - 1, currentPage + 1);
      page += 1
    ) {
      numberedPages.add(page);
    }

    let previousPage = 0;
    for (const page of [...numberedPages].sort((left, right) => left - right)) {
      if (previousPage > 0 && page - previousPage > 1) {
        const ellipsis = document.createElement("span");
        ellipsis.className = "page-ellipsis";
        ellipsis.setAttribute("aria-hidden", "true");
        ellipsis.textContent = "…";
        pageButtons.append(ellipsis);
      }

      addPageButton(String(page), page, {
        pageLabel: `Page ${page}`,
        current: page === currentPage
      });
      previousPage = page;
    }

    addPageButton("Next", Math.min(currentPage + 1, pageCount), {
      pageLabel: "Next page",
      disabled: currentPage === pageCount
    });
    addPageButton("Last", pageCount, {
      pageLabel: "Last page",
      disabled: currentPage === pageCount
    });

    pagination.hidden = pageCount <= 1;
  };

  const applyFilters = () => {
    const rows = Array.from(tableBody.querySelectorAll("tr"));
    const searchTerm = searchInput.value.trim().toLocaleLowerCase();
    const requiredStatus = statusFilter.value;
    const requiredLabel = labelFilter.value;
    const matchingRows = [];

    rows.forEach((tableRow) => {
      const rowIndex = Number(tableRow.dataset.rowIndex);
      const sourceRow = validatedCsv.rows[rowIndex];
      const rowState = validatedCsv.rowStates[rowIndex];
      const searchValues = [
        ...validatedCsv.headers
          .filter((header) => header !== "validation_status")
          .map((header) => {
            if (
              header === "Actual Label" ||
              (header === validatedCsv.labelColumn &&
                !validatedCsv.headers.includes("Actual Label"))
            ) {
              return getCurrentCorrectedLabel(rowIndex);
            }

            if (header === "Reason for Correction") {
              return rowState.reason;
            }

            return sourceRow[header];
          }),
        rowState.validationStatus,
        rowState.decision
      ];
      const matchesText = searchTerm === "" || searchValues.some((value) =>
        String(value ?? "").toLocaleLowerCase().includes(searchTerm)
      );
      const matchesStatus = requiredStatus === "all" ||
        rowState.validationStatus === requiredStatus;

      let matchesLabel = true;
      if (requiredLabel.startsWith("original:")) {
        const label = requiredLabel.slice("original:".length);
        matchesLabel =
          String(sourceRow[validatedCsv.labelColumn] ?? "") === label;
      } else if (requiredLabel.startsWith("corrected:")) {
        const label = requiredLabel.slice("corrected:".length);
        matchesLabel = getCurrentCorrectedLabel(rowIndex) === label;
      }

      if (matchesText && matchesStatus && matchesLabel) {
        matchingRows.push(tableRow);
      }
    });

    const total = validatedCsv?.rows.length ?? 0;
    const pageCount = Math.ceil(matchingRows.length / pageSize);
    currentPage = Math.min(currentPage, Math.max(pageCount, 1));
    const firstItem = matchingRows.length === 0
      ? 0
      : (currentPage - 1) * pageSize + 1;
    const lastItem = Math.min(currentPage * pageSize, matchingRows.length);
    filteredRowCount.textContent = matchingRows.length === 0
      ? `Showing 0 matching rows (${total} total).`
      : `Showing ${firstItem}–${lastItem} of ${matchingRows.length} matching ` +
        `rows (${total} total; page ${currentPage} of ${pageCount}).`;

    const visibleRows = new Set(
      matchingRows
        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
        .map((row) => row.dataset.rowIndex)
    );
    rows.forEach((tableRow) => {
      tableRow.hidden = !visibleRows.has(tableRow.dataset.rowIndex);
    });

    emptyState.hidden = total === 0 || matchingRows.length > 0;
    renderPagination(matchingRows.length);
  };

  const updateOutputCell = (rowIndex) => {
    const sourceRow = validatedCsv.rows[rowIndex];
    const rowState = validatedCsv.rowStates[rowIndex];
    const targetColumn = isHrSourceSchema(validatedCsv.headers)
      ? "Actual Label"
      : validatedCsv.labelColumn;
    const tableRow = tableBody.querySelector(
      `tr[data-row-index="${rowIndex}"]`
    );
    const targetCell = Array.from(
      tableRow.querySelectorAll("td[data-column-name]")
    ).find((cell) => cell.dataset.columnName === targetColumn);

    if (!targetCell) {
      return;
    }

    if (rowState.decision === "incorrect") {
      targetCell.textContent = rowState.correctedLabel;
    } else if (
      rowState.decision === "correct" &&
      targetColumn === "Actual Label"
    ) {
      targetCell.textContent = String(
        sourceRow[validatedCsv.labelColumn] ?? ""
      );
    } else {
      targetCell.textContent = String(sourceRow[targetColumn] ?? "");
    }
  };

  const updateRowPresentation = (rowIndex) => {
    const rowState = validatedCsv.rowStates[rowIndex];
    const tableRow = tableBody.querySelector(
      `tr[data-row-index="${rowIndex}"]`
    );
    const badge = tableRow.querySelector(".validation-state");
    const correctRadio = tableRow.querySelector(
      'input[type="radio"][value="correct"]'
    );
    const incorrectRadio = tableRow.querySelector(
      'input[type="radio"][value="incorrect"]'
    );
    const correctionSelect = tableRow.querySelector(
      "select[data-correction-labels]"
    );
    const reasonField = tableRow.querySelector(
      "[data-correction-reason-field]"
    );
    const reasonInput = reasonField.querySelector(
      "textarea[data-correction-reason]"
    );
    const undoButton = tableRow.querySelector("[data-clear-decision]");

    badge.textContent = rowState.validationStatus;
    const statusClass = rowState.validationStatus === "not_validated"
      ? "not-validated"
      : "validated";
    badge.className = `validation-state ${statusClass}`;
    tableRow.classList.toggle(
      "not-validated",
      rowState.validationStatus === "not_validated"
    );
    tableRow.classList.toggle(
      "validated",
      rowState.validationStatus === "validated"
    );

    correctRadio.checked = rowState.decision === "correct";
    incorrectRadio.checked = rowState.decision === "incorrect";
    correctionSelect.value = rowState.decision === "incorrect"
      ? rowState.correctedLabel
      : "";
    correctionSelect.disabled =
      rowState.decision !== "incorrect" || correctionSelect.options.length <= 1;
    reasonInput.value = String(rowState.reason ?? "");
    reasonField.hidden =
      rowState.decision !== "incorrect" && !incorrectRadio.checked;
    undoButton.disabled = rowState.decision === "no_decision" &&
      !correctRadio.checked && !incorrectRadio.checked;
    updateOutputCell(rowIndex);
    updateProgress();
    renderLabelFilter();
    applyFilters();
  };

  const setRowDecision = (rowIndex, decision, correctedLabel = null) => {
    const rowState = validatedCsv.rowStates[rowIndex];
    const isIncorrect = decision === "incorrect";

    rowState.decision = decision;
    rowState.correctedLabel = isIncorrect ? correctedLabel : null;
    rowState.validationStatus = decision === "no_decision"
      ? "not_validated"
      : "validated";
    updateRowPresentation(rowIndex);
  };

  const renderValidationTable = (parsedCsv) => {
    tableHead.replaceChildren();
    tableBody.replaceChildren();
    tableContainer.classList.remove("visible");
    currentPage = 1;

    const displayedHeaders = parsedCsv.headers.filter(
      (header) =>
        header !== "validation_status" &&
        header !== "Status" && 
        header !== "Folder Name"
    );
    const idColumnCharacterCount = parsedCsv.headers.includes("ID")
      ? parsedCsv.rows.reduce(
        (maximum, row) => Math.max(
          maximum,
          Array.from(String(row["ID"] ?? "")).length
        ),
        5
      )
      : null;
    if (!parsedCsv.rowStates) {
      parsedCsv.rowStates = parsedCsv.rows.map((row) => ({
        decision: "no_decision",
        validationStatus: "not_validated",
        correctedLabel: null,
        reason: String(row["Reason for Correction"] ?? ""),
        reasonEdited: false
      }));
    }
    const headerRow = document.createElement("tr");

    for (const header of displayedHeaders) {
      const tableHeader = document.createElement("th");
      tableHeader.scope = "col";
      tableHeader.dataset.columnName = header;
      tableHeader.textContent = header;
      if (header === "ID") {
        const idColumnWidth = `calc(${idColumnCharacterCount}ch + 24px)`;
        tableHeader.style.width = idColumnWidth;
        tableHeader.style.maxWidth = idColumnWidth;
      }
      headerRow.append(tableHeader);
    }

    const validationHeader = document.createElement("th");
    validationHeader.scope = "col";
    validationHeader.textContent = "Status";
    validationHeader.classList.add("validation-status-column");
    headerRow.append(validationHeader);

    const actionHeader = document.createElement("th");
    actionHeader.scope = "col";
    actionHeader.textContent = "Validation Action";
    actionHeader.classList.add("validation-action-column");
    headerRow.append(actionHeader);
    const dividerRow = document.createElement("tr");
    dividerRow.className = "table-gradient-divider";
    dividerRow.setAttribute("aria-hidden", "true");
    const dividerCell = document.createElement("td");
    dividerCell.colSpan = displayedHeaders.length + 2;
    dividerRow.append(dividerCell);
    tableHead.append(headerRow, dividerRow);

    parsedCsv.rows.forEach((row, rowIndex) => {
      const tableRow = document.createElement("tr");
      tableRow.dataset.rowIndex = String(rowIndex);
      const sourceId = String(row["ID"] ?? "");
      tableRow.dataset.rowId = sourceId === ""
        ? `row-${rowIndex + 1}`
        : sourceId;
      tableRow.classList.add("not-validated");

      for (const header of displayedHeaders) {
        const cell = document.createElement("td");
        cell.dataset.columnName = header;
        if (header === "ID") {
          const idColumnWidth = `calc(${idColumnCharacterCount}ch + 24px)`;
          cell.style.width = idColumnWidth;
          cell.style.maxWidth = idColumnWidth;
        }
        const value = String(row[header] ?? "");
        if (header === parsedCsv.labelColumn && value.trim() === "") {
          const warning = document.createElement("span");
          warning.className = "label-warning";
          warning.textContent = "Missing label";
          cell.append(warning);
        } else {
          appendCellValue(cell, header, value, rowIndex);
        }
        tableRow.append(cell);
      }

      const statusCell = document.createElement("td");
      statusCell.classList.add("validation-status-column");
      const statusBadge = document.createElement("span");
      statusBadge.className = "validation-state not-validated";
      statusBadge.textContent = parsedCsv.rowStates[rowIndex].validationStatus;
      statusCell.append(statusBadge);
      tableRow.append(statusCell);

      const actionCell = document.createElement("td");
      actionCell.classList.add("validation-action-column");
      const predictedLabel = String(row[parsedCsv.labelColumn] ?? "");
      actionCell.append(createRowAction(
        rowIndex,
        predictedLabel,
        parsedCsv.rowStates[rowIndex].reason
      ));
      tableRow.append(actionCell);

      tableBody.append(tableRow);
    });

    tableCaption.textContent = "";
    updateCorrectionDropdowns(correctionChoices);
    updateProgress();
    renderLabelFilter();
    applyFilters();
    tableContainer.classList.add("visible");
  };

  fileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (validatedCsv && hasUnsavedChanges()) {
      const replaceCurrent = window.confirm(
        "This CSV has unsaved validation decisions. " +
        "Replace it and discard those changes?"
      );
      if (!replaceCurrent) {
        fileInput.value = "";
        status.className = "";
        status.textContent =
          "Replacement cancelled. The current CSV and review are unchanged.";
        return;
      }
    }

    const hadCurrentCsv = validatedCsv !== null;
    status.className = "";
    status.textContent =
      `Reading and validating "${file.name}"... ` +
      (hadCurrentCsv ? "Your current review is kept until this file is valid." : "");
    status.setAttribute("aria-busy", "true");
    fileInput.disabled = true;
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    try {
      await correctionCatalogPromise;
      const text = await decodeCsvFile(file);
      const parsedCsv = parseCsvText(text);
      validateLabelColumn(parsedCsv);

      validatedCsv = null;
      sourceFileName = null;
      tableContainer.classList.remove("visible");
      tableHead.replaceChildren();
      tableBody.replaceChildren();
      emptyState.hidden = true;
      searchInput.value = "";
      statusFilter.value = "all";
      labelFilter.value = "all";
      filteredRowCount.textContent = "Showing 0 of 0 rows.";
      currentPage = 1;
      pageButtons.replaceChildren();
      pageSelect.replaceChildren();
      pagination.hidden = true;
      exportButton.disabled = true;
      exportMessage.textContent = "";
      exportMessage.className = "";

      validatedCsv = parsedCsv;
      validatedCsv.correctionChoices = [...correctionChoices];
      sourceFileName = file.name;

      const hrSource = isHrSourceSchema(parsedCsv.headers);

      const blankLabels = parsedCsv.rows.filter(
        (row) => String(row[parsedCsv.labelColumn] ?? "").trim() === ""
      ).length;

      renderValidationTable(parsedCsv);
      decisionBaseline = getDecisionSnapshot();
      fileSummary.textContent =
        `${parsedCsv.rows.length} data rows, ${parsedCsv.headers.length} columns, ` +
        `${hrSource ? "HR source schema" : "generic CSV schema"}.`;
      fileSummary.hidden = false;

      const catalogWarning = correctionCatalogError
        ? ` ${formatValidationError(correctionCatalogError)} ` +
          "Incorrect/replacement choices are disabled."
        : "";

      if (blankLabels > 0) {
        status.className = "error";
        status.textContent =
          `${parsedCsv.rows.length - blankLabels} rows have a label. ` +
          `${blankLabels} rows need a label review.${catalogWarning}`;
      } else if (correctionCatalogError) {
        status.className = "error";
        status.textContent = `Validated "${file.name}".${catalogWarning}`;
      } else {
        status.className = "success";
        status.textContent = `Validated "${file.name}".`;
      }

      exportButton.disabled = false;
    } catch (error) {
      console.error("CSV upload validation failed.", error);
      fileInput.value = "";
      status.className = "error";
      status.textContent =
        `${hadCurrentCsv ? "The new CSV could not be loaded; your current review is unchanged. " : ""}` +
        formatValidationError(error) +
        (correctionCatalogError
          ? ` ${formatValidationError(correctionCatalogError)} Incorrect/replacement choices are disabled.`
          : "");
    } finally {
      status.removeAttribute("aria-busy");
      fileInput.disabled = false;
    }
  });

  tableBody.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const row = target.closest("tr");
    if (!row) {
      return;
    }

    const rowIndex = Number(row.dataset.rowIndex);
    if (target instanceof HTMLInputElement && target.type === "radio") {
      if (target.value === "correct") {
        const correctionSelect = row.querySelector(
          "select[data-correction-labels]"
        );
        row.querySelector("[data-correction-reason-field]").hidden = true;
        correctionSelect.value = "";
        setRowDecision(rowIndex, "correct");
      } else {
        if (validatedCsv.rowStates[rowIndex].decision !== "no_decision") {
          setRowDecision(rowIndex, "no_decision");
        }

        target.checked = true;
        const correctionSelect = row.querySelector(
          "select[data-correction-labels]"
        );
        correctionSelect.disabled = correctionSelect.options.length <= 1;
        row.querySelector("[data-correction-reason-field]").hidden = false;
        row.querySelector("[data-clear-decision]").disabled = false;
      }
      return;
    }

    if (
      !(target instanceof HTMLSelectElement) ||
      !target.matches("select[data-correction-labels]")
    ) {
      return;
    }

    if (target.value === "") {
      setRowDecision(rowIndex, "no_decision");
      target.closest("tr").querySelector(
        'input[type="radio"][value="incorrect"]'
      ).checked = true;
      target.closest("tr").querySelector(
        "[data-correction-reason-field]"
      ).hidden = false;
      target.disabled = target.options.length <= 1;
      target.closest("tr").querySelector("[data-clear-decision]").disabled =
        false;
      return;
    }

    if (correctionChoices.includes(target.value)) {
      setRowDecision(rowIndex, "incorrect", target.value);
    }
  });

  tableBody.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLTextAreaElement) ||
        !target.matches("textarea[data-correction-reason]")) {
      return;
    }

    const row = target.closest("tr");
    if (!row) {
      return;
    }

    const rowState = validatedCsv.rowStates[Number(row.dataset.rowIndex)];
    rowState.reason = target.value;
    rowState.reasonEdited = true;
    const reasonCell = row.querySelector(
      'td[data-column-name="Reason for Correction"]'
    );
    if (reasonCell) {
      reasonCell.textContent = target.value;
    }
    const reasonCounter = row.querySelector(".reason-character-count");
    if (reasonCounter) {
      reasonCounter.textContent =
        `${target.value.length} / ${MAX_REASON_LENGTH} characters`;
    }
  });

  tableBody.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    if (target.matches("[data-view-content]")) {
      const row = target.closest("tr");
      if (!row || !validatedCsv) {
        return;
      }

      const rowIndex = Number(row.dataset.rowIndex);
      const sourceRow = validatedCsv.rows[rowIndex];
      if (!sourceRow) {
        status.className = "error";
        status.textContent =
          "The selected row's File Content could not be found.";
        return;
      }

      const sourceId = String(sourceRow["ID"] ?? "");
      fileContentDialogTitle.textContent = sourceId
        ? `File content for ID ${sourceId}`
        : `File content for row ${rowIndex + 1}`;
      fileContentDialogText.textContent =
        String(sourceRow["File Content"] ?? "");
      fileContentDialog.showModal();
      return;
    }

    if (!target.matches("[data-clear-decision]")) {
      return;
    }

    const row = target.closest("tr");
    if (row) {
      setRowDecision(Number(row.dataset.rowIndex), "no_decision");
    }
  });

  closeFileContentDialogButton.addEventListener("click", () => {
    fileContentDialog.close();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && fileContentDialog.open) {
      event.preventDefault();
      fileContentDialog.close();
    }
  });

  searchInput.addEventListener("input", () => {
    currentPage = 1;
    applyFilters();
  });
  statusFilter.addEventListener("change", () => {
    currentPage = 1;
    applyFilters();
  });
  labelFilter.addEventListener("change", () => {
    currentPage = 1;
    applyFilters();
  });
  pageSelect.addEventListener("change", () => {
    const requestedPage = Number(pageSelect.value);
    if (!Number.isInteger(requestedPage) || requestedPage < 1) {
      return;
    }

    currentPage = requestedPage;
    applyFilters();
  });
  pageButtons.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const pageButton = target.closest("button[data-page]");
    if (!(pageButton instanceof HTMLButtonElement) ||
        pageButton.disabled) {
      return;
    }

    const requestedPage = Number(pageButton.dataset.page);
    if (!Number.isInteger(requestedPage) || requestedPage < 1) {
      return;
    }

    currentPage = requestedPage;
    applyFilters();
    pageButtons.querySelector(
      `button[data-page="${currentPage}"]`
    )?.focus();
  });
  clearFiltersButton.addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "all";
    labelFilter.value = "all";
    currentPage = 1;
    applyFilters();
  });

  exportButton.addEventListener("click", () => {
    try {
      if (!validatedCsv || !sourceFileName) {
        throw new CsvValidationError(
          "Load a valid CSV file before exporting."
        );
      }

      const output = buildCsvOutput(validatedCsv);
      const fileName = getValidatedFileName(sourceFileName);
      const blob = new Blob([output.text], {
        type: "text/csv;charset=utf-8"
      });
      const downloadUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = fileName;
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

      decisionBaseline = getDecisionSnapshot();
      exportMessage.className = "success";
      exportMessage.textContent = `Downloaded ${fileName}.`;
    } catch (error) {
      console.error("CSV export failed.");
      exportMessage.className = "error";
      exportMessage.textContent = formatValidationError(error);
    }
  });
}

if (typeof document !== "undefined") {
  initializeValidator();
}
