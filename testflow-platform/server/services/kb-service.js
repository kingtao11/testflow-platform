const db = require('../db');

/**
 * Knowledge Base Service
 * Handles ima KB retrieval and context formatting.
 * Falls back gracefully when KB is unavailable.
 */

// In-memory cache for KB search results (TTL: 5 minutes)
const searchCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Retrieve knowledge from specified KBs for a given query
 * @param {number} projectId
 * @param {string[]} kbIds - Array of KB IDs to search
 * @param {string} query - The search query (usually the feature description)
 * @param {number} maxChars - Max characters for combined context
 * @returns {Promise<{context: string, chunksCount: number}>}
 */
async function retrieveKnowledge(projectId, kbIds, query, maxChars = 8000) {
  if (!kbIds || kbIds.length === 0) {
    return { context: '', chunksCount: 0 };
  }

  // Get project's KB configs for max_results settings
  const kbConfigs = db.prepare(
    'SELECT * FROM ai_kb_configs WHERE project_id = ? AND kb_id IN (' +
    kbIds.map(() => '?').join(',') + ') AND enabled = 1'
  ).all(projectId, ...kbIds);

  if (kbConfigs.length === 0) {
    return { context: '', chunksCount: 0 };
  }

  const allChunks = [];
  const cacheKey = `${projectId}:${kbIds.sort().join(',')}:${query}`;

  // Check cache first
  const cached = searchCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp) < CACHE_TTL_MS) {
    return { context: cached.context, chunksCount: cached.chunksCount };
  }

  // Search each KB (with concurrency and timeout)
  const searchPromises = kbConfigs.map(config =>
    searchSingleKB(config.kb_id, query, config.max_results || 3)
  );

  // 3-second overall timeout for KB retrieval
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('知识库检索超时')), 3000)
  );

  try {
    const results = await Promise.race([
      Promise.all(searchPromises),
      timeoutPromise,
    ]);

    results.forEach((chunks, idx) => {
      if (chunks && chunks.length > 0) {
        chunks.forEach(chunk => {
          allChunks.push({
            kb_name: kbConfigs[idx]?.kb_name || '未知知识库',
            kb_id: kbConfigs[idx]?.kb_id || '',
            content: chunk,
          });
        });
      }
    });
  } catch (err) {
    console.log('KB retrieval error (non-blocking):', err.message);
    // Return whatever we may have collected
  }

  if (allChunks.length === 0) {
    return { context: '', chunksCount: 0 };
  }

  // Format context with truncation
  const formatted = formatKBContext(allChunks, maxChars);

  // Cache result
  searchCache.set(cacheKey, {
    context: formatted,
    chunksCount: allChunks.length,
    timestamp: Date.now(),
  });

  return { context: formatted, chunksCount: allChunks.length };
}

/**
 * Search a single KB for relevant content
 * Currently uses a simulated search; replace with ima-mcp search_knowledge when available
 */
async function searchSingleKB(kbId, query, maxResults) {
  // Attempt to use ima-mcp search_knowledge via the MCP tool
  // Falls back to simulated results when MCP is not available
  try {
    // This will be replaced with actual ima-mcp call when the MCP connector is available
    // const result = await imaMcp.search_knowledge({ kb_id: kbId, query, limit: maxResults });
    // return result.items.map(item => item.content || item.snippet);

    // For now, return empty — KB is not available without MCP
    return [];
  } catch (err) {
    console.log(`KB search failed for ${kbId}:`, err.message);
    return [];
  }
}

/**
 * Format KB chunks into a structured context string
 */
function formatKBContext(chunks, maxChars) {
  let result = '## 业务知识库参考\n\n';
  let charCount = result.length;
  const MAX_TOTAL = maxChars;

  // Group by KB
  const byKB = {};
  chunks.forEach(chunk => {
    if (!byKB[chunk.kb_id]) byKB[chunk.kb_id] = { name: chunk.kb_name, chunks: [] };
    byKB[chunk.kb_id].chunks.push(chunk.content);
  });

  for (const [kbId, kbData] of Object.entries(byKB)) {
    const header = `### ${kbData.name}\n`;
    if (charCount + header.length > MAX_TOTAL) break;
    result += header;
    charCount += header.length;

    for (const content of kbData.chunks) {
      const snippet = `> ${content.slice(0, 300).replace(/\n/g, '\n> ')}\n\n`;
      if (charCount + snippet.length > MAX_TOTAL) {
        result += '...(内容已截断)\n';
        charCount = MAX_TOTAL;
        break;
      }
      result += snippet;
      charCount += snippet.length;
    }
  }

  return result.length <= MAX_TOTAL ? result : result.slice(0, MAX_TOTAL);
}

/**
 * Get available KBs for a user (from ima-mcp)
 * Falls back to empty when MCP is not available
 */
async function getAvailableKBs() {
  try {
    // This will be replaced with actual ima-mcp get_knowledge_base_list call
    // const result = await imaMcp.get_knowledge_base_list({});
    // return result.list || [];
    return [];
  } catch (err) {
    console.log('Failed to fetch KB list:', err.message);
    return [];
  }
}

/**
 * Clear the search cache
 */
function clearCache() {
  searchCache.clear();
}

// Auto-clean expired cache entries every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of searchCache.entries()) {
    if (now - value.timestamp > CACHE_TTL_MS) {
      searchCache.delete(key);
    }
  }
}, 10 * 60 * 1000);

module.exports = {
  retrieveKnowledge,
  searchSingleKB,
  getAvailableKBs,
  clearCache,
};
