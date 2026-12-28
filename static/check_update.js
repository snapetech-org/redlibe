async function checkInstanceUpdateStatus() {
    try {
        const response = await fetch('/commits.atom');
        const text = await response.text();
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, "application/xml");
        const entries = xmlDoc.getElementsByTagName('entry');
        const localCommit = document.getElementById('git_commit').dataset.value;

        let statusMessage = '';

        if (entries.length > 0) {
            const commitHashes = Array.from(entries).map(entry => {
                const id = entry.getElementsByTagName('id')[0].textContent;
                return id.split('/').pop();
            });

            const commitIndex = commitHashes.indexOf(localCommit);

            if (commitIndex === 0) {
                statusMessage = "✅ " + T("Instance is up to date.");
            } else if (commitIndex > 0) {
                statusMessage = "⚠️ " + T("This instance is not up to date and is {0} commits old. Test and confirm on an up-to-date instance before reporting.", commitIndex);
                document.getElementById('error-446').remove();
            } else {
                statusMessage = "⚠️ " + T("This instance is not up to date and is at least {0} commits old. Test and confirm on an up-to-date instance before reporting.", commitHashes.length);
                document.getElementById('error-446').remove();
            }
        } else {
            statusMessage = "⚠️ " + T("Unable to fetch commit information.");
        }

        document.getElementById('update-status').innerText = statusMessage;
    } catch (error) {
        console.error('Error fetching commits:', error);
        document.getElementById('update-status').innerText = "⚠️ " + T("Error checking update status: {0}", error);
    }
}

async function checkOtherInstances() {
    try {
        const response = await fetch('/instances.json');
        const data = await response.json();
        const instances = window.location.host.endsWith('.onion') ? data.instances.filter(i => i.onion) : data.instances.filter(i => i.url);
        if (instances.length == 0) return;
        const randomInstance = instances[Math.floor(Math.random() * instances.length)];
        const instanceUrl = randomInstance.url ?? randomInstance.onion;
        // Set the href of the <a> tag to the instance URL with path included
        document.getElementById('random-instance').href = instanceUrl + window.location.pathname;
        document.getElementById('random-instance').innerText = T("Visit Random Instance");
    } catch (error) {
        console.error('Error fetching instances:', error);
        document.getElementById('update-status').innerText = "⚠️ " + T("Error checking other instances: {0}", error);
    }
}

// Set the target URL when the page loads
window.addEventListener('load', checkOtherInstances);

checkInstanceUpdateStatus();
