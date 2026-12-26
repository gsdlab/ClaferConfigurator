/*
Copyright (C) 2012 - 2014 Alexander Murashkin, Neil Redman <http://gsd.uwaterloo.ca>

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
function Worker(host){
    this.host = host;
    this.data = new DataTable();    
    this.resetGeneration();
    this.selectedBackend = null;
    this.firstTime = true;
}

// The variants of a temporal model are its traces of length 1 (the backend runs it with
// "temporal_args"): each trace has a single state, so it is shown as an instance.
function tracesAsInstances(text)
{
    return text.replace(/^=== Trace ([0-9]+) Begin ===$/gm, "=== Instance $1 Begin ===")
               .replace(/^--- Trace ([0-9]+) End ---$/gm, "--- Instance $1 End ---")
               .replace(/^--- (State|Loop back to state) [0-9]+ ---\n/gm, "");
}

Worker.method("processIGOutput", function(output)
{
    if (output.ig_args != "")
    {
        this.host.print("ClaferConfigurator> " + output.ig_args + "\n");
    }       

    if (output.message)
    {
        this.host.print(output.message);             
        return;
    }

    var textOutputFromIG = output.data;

    // InstanceConverter removes prompts after chunks have been joined.
    // A chunk can begin inside a JSON string, where prompt text is data.

    if ($("#instanceGenerationState").val() != "none") // if we are generating instances currently
    {
        var obj = this.checkForCommonErrorsAndFilter(output.error);

        if (obj.error != ""){
            this.onGenerationError(obj.error);
            return; 
        }

        // Detect control messages on the accumulated stream, never inside a chunk.
        var obj = this.checkForCommonErrorsAndFilter(this.unparsedInstances + (textOutputFromIG || ""));
        var error = obj.error;
        var filteredTextOutputFromIG = obj.filteredInput;

        if (filteredTextOutputFromIG && (filteredTextOutputFromIG != ""))
        {
            var previousUnparsed = this.unparsedInstances;
            this.unparsedInstances = "";
            this.freshUnparsedInstances = filteredTextOutputFromIG;
            try
            {
                if (this.updateInstanceData())
                {
                    this.onGenerationSuccess();
                    return;
                } // else we continue generating
            }
            catch (e)
            {
                this.unparsedInstances = previousUnparsed;
                this.freshUnparsedInstances = "";
                this.onGenerationError((e && e.message ? e.message : String(e)) + "\n");
                return;
            }
        }

        if (obj.error != ""){
            this.onGenerationError(error);    
            return; 
        }

    }
    else
    {
        if (textOutputFromIG && (textOutputFromIG != ""))
        {
            var promptPrefix = this.promptPattern();
            var idleText = promptPrefix
                ? textOutputFromIG.replace(new RegExp("(^|\\n)" + promptPrefix, "g"), "$1")
                : textOutputFromIG;
            if (idleText != "")
                this.host.print(idleText);
        }
    }
});

Worker.method("updateInstanceData", function()
{
    var dataSource = new Object(); // creating a datasource to load a DataTable from
    // the whole text, since a chunk of the output may end in the middle of a line
    var nextUnparsed = tracesAsInstances(this.unparsedInstances + this.freshUnparsedInstances);

    dataSource.error = false;
    dataSource.output = "";

    /* getting XML from unparsed data */
    var converter = new InstanceConverter(nextUnparsed);
    dataSource.instancesXML = converter.convertFromClaferMooOutputToXML(); 

    this.unparsedInstances = nextUnparsed;
    this.freshUnparsedInstances = "";

    dataSource.claferJSON = this.claferJSON;
    dataSource.claferXML = this.claferXML;
    dataSource.unparsedInstances = this.unparsedInstances;   

    this.data.loadFromDataSource(dataSource); // now we are creating a unified data source that has all the data processed

//    this.host.storage.instanceFilter.onDataLoaded(this.data);

    this.instancesCounter = this.data.instanceCount;

    if (this.instancesCounter == this.requiredNumberOfInstances)
    {
        return true;
    } 

    return false;
});

Worker.method("promptPattern", function()
{
    var specifics = this.host.storage.backend && this.host.storage.backend.presentation_specifics;
    var prompts = [].concat((specifics && specifics.prompt_title) || []).filter(Boolean)
        .map(function(prompt) { return prompt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); });
    return prompts.length ? "(?:(?:" + prompts.join("|") + "))*" : "";
});

Worker.method("checkForCommonErrorsAndFilter", function(instanceOutput)
{
    var result = new Object();
    result.filteredInput = instanceOutput;
    result.error = "";

    var specifics = this.host.storage.backend.presentation_specifics;
    // a temporal model yields traces instead of instances; each may be a list, of the messages of
    // the backends that --backend auto chooses from
    var messages = [].concat(specifics.no_more_instances || [], specifics.no_more_traces || []);

    var promptPrefix = this.promptPattern();
    for (var i = 0; i < messages.length; i++)
    {
        var marker = messages[i] && new RegExp("(^|\\n)" + promptPrefix + messages[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^\\r\\n]*(?=\\r?\\n|$)", "g");
        if (marker && marker.test(instanceOutput))
        {
            result.error = messages[i] + "\n";
            result.filteredInput = instanceOutput.replace(marker, "$1");
            break;
        }
    }

    return result;
});

Worker.method("onGenerationError", function(error){
    this.host.print(error);
    this.onGenerationComplete();
});

Worker.method("onGenerationSuccess", function(){
    this.onGenerationComplete();
});

Worker.method("onGenerationComplete", function(){
    $("#instanceGenerationState").val("none");    

    if (this.instancesCounter == this.requiredNumberOfInstances)
    {
        this.host.print("All requested instances were generated\n");
    }
    else if (this.instancesCounter == this.initialNumberOfInstances)
    {
        this.host.print("Could not generate any instance\n");        
    }
    else
    {
        this.host.print("Generated " + (this.instancesCounter - this.initialNumberOfInstances) + " out of " + (this.requiredNumberOfInstances - this.initialNumberOfInstances) + " instances\n");        
    }

    this.refreshViews();
});

Worker.method("refreshViews", function(){

//    alert("refresh views");
    var matrixModule = this.host.findModule("mdFeatureQualityMatrix");
    var constraintModule = this.host.findModule("mdConstraints");

    this.host.storage.instanceFilter.onDataLoaded(this.data);
//    alert(this.host.storage.instanceFilter.data.instanceMatch);
    matrixModule.onDataLoaded(this.data);
    constraintModule.onDataLoaded(this.data);

    if (this.firstTime === true) 
    {
        this.firstTime = false;
        //console.log("firstTime");
        $.updateWindowContent(matrixModule.id, matrixModule.getContent());
        matrixModule.onRendered();
    }
    else
    {
        //console.log("NOTfirstTime");
        matrixModule.refresh();
    }

});

Worker.method("initializeGeneration", function(){
    if ($("#instanceGenerationState").val() == "none")
    {
        $("#instanceGenerationState").val("running");
        this.initialNumberOfInstances = this.instancesCounter;
        this.requiredNumberOfInstances = parseInt($("#instancesToGet").val()) + this.initialNumberOfInstances;       
        this.host.print("Trying to generate " + (this.requiredNumberOfInstances - this.initialNumberOfInstances) + " instances...\n");        
    }
});

Worker.method("resetGeneration", function(){
    this.unparsedInstances = "";
    this.freshUnparsedInstances = "";
    this.igError = "";
    this.data.clear();
    this.requiredNumberOfInstances = 0;
    this.initialNumberOfInstances = 0;
    this.instancesCounter = 0;
});

