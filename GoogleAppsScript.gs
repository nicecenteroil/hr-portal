/**
 * Google Apps Script (Code.gs) for Nicecenter Oil - Leave Recording App
 * 
 * INSTRUCTIONS FOR DEPLOYMENT:
 * 1. Open your Google Sheet that stores the leave data.
 * 2. In the top menu, go to Extensions > Apps Script.
 * 3. Delete any existing code in the editor, and paste this entire code block.
 * 4. Ensure you have three sheets named exactly: "Employees", "Leaves", and "Holidays".
 * 5. Click the "Save" (floppy disk) icon.
 * 6. Click "Deploy" > "New deployment" in the top right.
 * 7. Click the gear icon (Select type) and select "Web app".
 * 8. Set the fields:
 *    - Description: "Nice HR Status Update Engine"
 *    - Execute as: "Me" (your-email@gmail.com)
 *    - Who has access: "Anyone" (This is crucial for the web app to connect offline/without login)
 * 9. Click "Deploy". Authorize permissions if prompted.
 * 10. Copy the generated "Web app URL" and paste it as the `API_URL` at the top of your `app.js` file.
 */

// Global Configuration
const SHEET_EMPLOYEES = "Employees";
const SHEET_LEAVES = "Leaves";
const SHEET_HOLIDAYS = "Holidays";

/**
 * Handle GET Requests (Read data from Sheets)
 */
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    
    // 1. Load Employees
    const empSheet = ss.getSheetByName(SHEET_EMPLOYEES);
    const employees = empSheet ? getSheetDataAsJson(empSheet) : [];
    
    // 2. Load Leaves
    const leaveSheet = ss.getSheetByName(SHEET_LEAVES);
    const leaves = leaveSheet ? getSheetDataAsJson(leaveSheet) : [];
    
    // 3. Load Holidays
    const holSheet = ss.getSheetByName(SHEET_HOLIDAYS);
    const holidays = holSheet ? getSheetDataAsJson(holSheet) : [];
    
    const result = {
      success: true,
      employees: employees,
      leaves: leaves,
      holidays: holidays
    };
    
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
      
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Handle POST Requests (Add/Update Leaves)
 */
function doPost(e) {
  try {
    const postData = JSON.parse(e.postData.contents);
    const action = postData.action;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const leaveSheet = ss.getSheetByName(SHEET_LEAVES);
    
    if (!leaveSheet) {
      throw new Error("Leaves sheet not found!");
    }
    
    if (action === "addLeave") {
      // 1. Get header column names to map JSON properties to correct columns
      const headers = leaveSheet.getRange(1, 1, 1, leaveSheet.getLastColumn()).getValues()[0];
      const newRow = [];
      
      headers.forEach(header => {
        const cleanHeader = header.trim();
        if (cleanHeader === "timestamp") {
          newRow.push(new Date());
        } else if (postData[cleanHeader] !== undefined) {
          newRow.push(postData[cleanHeader]);
        } else if (cleanHeader === "status") {
          newRow.push("approved"); // Defaults to approved on submit
        } else {
          newRow.push("");
        }
      });
      
      leaveSheet.appendRow(newRow);
      return ContentService.createTextOutput(JSON.stringify({ success: true, message: "Leave added successfully" }))
        .setMimeType(ContentService.MimeType.JSON);
        
    } else if (action === "updateLeaveStatus") {
      const leaveId = postData.id;
      const newStatus = postData.status;
      
      if (!leaveId || !newStatus) {
        throw new Error("Missing id or status parameters");
      }
      
      const updated = setLeaveColumnValue(leaveSheet, leaveId, "status", newStatus);
      
      if (updated) {
        return ContentService.createTextOutput(JSON.stringify({ success: true, message: "Leave status updated to " + newStatus }))
          .setMimeType(ContentService.MimeType.JSON);
      } else {
        throw new Error("Leave record with ID " + leaveId + " not found");
      }
      
    } else if (action === "cancelLeave") {
      // Backward compatibility/direct cancellation fallback:
      // Updates status to 'pending_cancel' instead of deleting the row
      const leaveId = postData.id;
      
      if (!leaveId) {
        throw new Error("Missing leave id parameter");
      }
      
      const updated = setLeaveColumnValue(leaveSheet, leaveId, "status", "pending_cancel");
      
      if (updated) {
        return ContentService.createTextOutput(JSON.stringify({ success: true, message: "Leave status updated to pending_cancel" }))
          .setMimeType(ContentService.MimeType.JSON);
      } else {
        throw new Error("Leave record with ID " + leaveId + " not found");
      }
      
    } else {
      throw new Error("Invalid action: " + action);
    }
    
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Utility: Converts a sheet to a JSON array of objects using its header row
 */
function getSheetDataAsJson(sheet) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  
  if (lastRow <= 1) return []; // Empty sheet or only header row
  
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  
  const result = [];
  
  for (let i = 0; i < data.length; i++) {
    const rowObj = {};
    let isEmptyRow = true;
    
    for (let j = 0; j < headers.length; j++) {
      const val = data[i][j];
      const key = headers[j].trim();
      
      if (key !== "") {
        rowObj[key] = val;
        if (val !== "") isEmptyRow = false;
      }
    }
    
    if (!isEmptyRow) {
      result.push(rowObj);
    }
  }
  
  return result;
}

/**
 * Utility: Finds a row by its 'id' column value and updates a specific column's value
 */
function setLeaveColumnValue(sheet, recordId, columnName, newValue) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  
  if (lastRow <= 1) return false;
  
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const idColIndex = headers.indexOf("id") + 1;
  const targetColIndex = headers.indexOf(columnName) + 1;
  
  if (idColIndex === 0 || targetColIndex === 0) {
    throw new Error("Could not find 'id' or '" + columnName + "' columns in sheet header!");
  }
  
  const idValues = sheet.getRange(2, idColIndex, lastRow - 1, 1).getValues();
  
  for (let i = 0; i < idValues.length; i++) {
    if (idValues[i][0].toString() === recordId.toString()) {
      const targetRowIndex = i + 2; // Offset for 1-based index and header row
      sheet.getRange(targetRowIndex, targetColIndex).setValue(newValue);
      return true;
    }
  }
  
  return false;
}
