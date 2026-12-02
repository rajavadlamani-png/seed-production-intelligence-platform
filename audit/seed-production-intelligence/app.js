const modeInputs=[...document.querySelectorAll('input[name="audit-mode"]')];
const reportOptions=document.getElementById("report-options");
const note=document.getElementById("availability-note");
const openDrainage=document.getElementById("open-drainage");
const continueButton=document.getElementById("continue-selection");

function selectedMode(){return modeInputs.find(input=>input.checked)?.value||"drainage";}
function selectedReport(){return document.querySelector('input[name="report-mode"]:checked')?.value||"combined";}

function updateSelection(){
  const mode=selectedMode();
  const both=mode==="both";
  reportOptions.classList.toggle("hidden",!both);
  openDrainage.classList.toggle("hidden",mode!=="drainage");
  continueButton.classList.toggle("hidden",mode==="drainage");
  continueButton.disabled=mode==="soc";
  continueButton.textContent=mode==="soc"?"SOC module not yet available":"Open available Single Drainage module";

  if(mode==="drainage"){
    note.textContent="The existing Single Drainage Audit is available. Its administrator sign-in, project register, original KML intake and PDF report remain in the existing workbench.";
  }else if(mode==="soc"){
    note.textContent="SOC Audit is being prepared. The shared intake pattern is defined, but SOC processing, its backend records and SOC report generation are not yet connected.";
  }else{
    const report=selectedReport();
    note.textContent=(report==="combined"?"You selected one combined report. ":"You selected separate reports. ")+"Only the existing Single Drainage module is currently operational. SOC processing and the requested combined/separate report output are not yet enabled.";
  }
}

modeInputs.forEach(input=>input.addEventListener("change",updateSelection));
document.querySelectorAll('input[name="report-mode"]').forEach(input=>input.addEventListener("change",updateSelection));

continueButton.addEventListener("click",()=>{
  if(selectedMode()!=="both") return;
  const reportLabel=selectedReport()==="combined"?"one combined report":"separate reports";
  const message="SOC Audit is not operational yet. No SOC analysis will run and no "+reportLabel+" will be generated. Continue to the existing Single Drainage Audit only?";
  if(window.confirm(message)) window.location.href="../";
});

updateSelection();
