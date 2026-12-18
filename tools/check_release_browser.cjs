/* Read-only fixture browser gate for the merged release and script boot order. */
'use strict';
process.env.PRISM_STEP12='1';
process.env.PRISM_MERGE_RELEASE_ONLY='1';
require('./prism_components_capture.cjs');
