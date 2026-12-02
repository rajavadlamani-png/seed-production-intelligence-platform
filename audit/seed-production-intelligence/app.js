const modeInputs=[...document.querySelectorAll('input[name="audit-mode"]')];
const reportOptions=document.getElementById("report-options");
const note=document.getElementById("availability-note");
const openDrainage=document.getElementById("open-drainage");
const continueButton=document.getElementById("continue-selection");

function selectedMode(){return modeInputs.find(input=>input.checked)?.value||"drainage";}
function updateSelection(){
  const mode=selectedMode();
  const both=mode==="both";
  reportOptions.classList.toggle("hidden",!both);
  openDrainage.classList.toggle("hidden",mode!=="drainage");
  continueButton.classList.toggle("hidden",mode==="drainage");
  if(mode==="drainage"){
    note.textContent="The existing Single Drainage Audit is available. Its administrator sign-in, project register, original KML intake and PDF report remain in the existing workbench.";
  }else if(mode==="soc"){
    note.textContent="SOC Audit is being prepared. The shared intake pattern is defined, but SOC processing and SOC report generation are not yet connected.";
  }else{
    const report=document.querySelector('input[name="report-mode"]:checked')?.value||"combined";
    note.textContent=(report==="combined"?"Combined report selected. ":"Separate reports selected. ")+"The Single Drainage module is available; SOC processing and the requested report output are not yet enabled.";
  }
}
modeInputs.forEach(input=>input.addEventListener("change",updateSelection));
document.querySelectorAll('input[name="report-mode"]').forEach(input=>input.addEventListener("change",updateSelection));
continueButton.addEventListener("click",()=>{
  const mode=selectedMode();
  const report=document.querySelector('input[name="report-mode"]:checked')?.value||"combined";
  if(mode==="soc"){
    note.textContent="SOC Audit cannot be started yet. No SOC analysis or report has been generated. The workbench will be enabled after the SOC method, data sources and backend workflow are approved.";
    return;
  }
  if(mode==="both"){
    note.textContent=(report==="combined"?"Combined report":"Separate reports")+" is recorded as your preference, but only the existing Single Drainage Audit is currently operational. SOC is not started and no combined/separate SOC report will be produced. Open Single Drainage Audit separately when you are ready.";
    return;
  }
});
updateSelection();
