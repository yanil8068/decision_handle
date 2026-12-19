import { configureStore } from "@reduxjs/toolkit";
import decisionsReducer from "./decisionsSlice";

export const store = configureStore({
  reducer: {
    decisions: decisionsReducer,
  },
});
