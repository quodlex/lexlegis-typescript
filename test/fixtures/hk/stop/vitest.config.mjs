// Runs the law files in name order, so that a later file comes after the hook failure (HK-5).
export default {
  test: {
    sequence: {
      sequencer: class {
        async shard(files) {
          return files;
        }
        async sort(files) {
          return [...files].sort((a, b) => (a.moduleId < b.moduleId ? -1 : 1));
        }
      },
    },
  },
};
